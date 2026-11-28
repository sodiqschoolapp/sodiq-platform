import type { Subscription, SubscriptionList } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { countButton, countsDrawn, countText } from '@/testing/list-counts';
import { panelAction } from '@/testing/panel';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';
import { moneyText } from './subscriptions-page';

// Task 11.28 (pull request #406): the Super Admin's Subscriptions page. `03`, Subscriptions:
// "Above the list, the yearly cost of the active subscriptions, one total per currency ... The
// two currencies are never added together." All names are invented.

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const SOUTH = { id: uid(900), name: 'South' };

const row = (n: number, fields: Partial<Subscription> = {}): Subscription => ({
  id: uid(100 + n),
  name: `Service ${String(n)}`,
  provider: `Provider ${String(n)}`,
  website: null,
  purpose: null,
  branch: null,
  planName: 'Business',
  seats: 20,
  currency: 'USD',
  priceMinor: 1050,
  price: '10.50',
  billing: 'monthly',
  startsOn: '2026-09-01',
  nextRenewalOn: '2026-12-20',
  daysLeft: 22,
  mark: 'due_soon',
  autoRenews: true,
  responsible: null,
  accountEmail: null,
  notes: null,
  state: 'active',
  endedOn: null,
  version: 1,
  ...fields,
});

const listOf = (
  rows: Subscription[],
  totals: SubscriptionList['yearlyTotals'] = [],
): SubscriptionList => ({ today: '2026-11-28', rows, yearlyTotals: totals });

const OWNER = {
  staffRecordId: uid(500),
  staffId: 'S-260001',
  firstName: 'Malika',
  lastName: 'Ownerova',
  left: false,
  inactive: false,
};

const choices = {
  branches: [{ id: NORTH.id, name: NORTH.name }, SOUTH],
  people: [
    {
      staffRecordId: uid(500),
      staffId: 'S-260001',
      firstName: 'Malika',
      lastName: 'Ownerova',
      left: false,
      inactive: false,
    },
  ],
};

const session = (language: 'en' | 'ru' = 'en', role: 'super_admin' | 'principal' = 'super_admin') =>
  sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH],
    language,
  });

const cellsOf = (): string[][] =>
  [...document.querySelectorAll('tbody tr')].map((one) =>
    [...one.querySelectorAll('td')].map((cell) => cell.textContent),
  );

const totalsShown = (): string[] =>
  [...document.querySelectorAll('[data-currency]')].map((one) => one.textContent);

async function openRow(text: string) {
  await waitFor(() => {
    expect(cellsOf().some((cells) => cells.some((cell) => cell.includes(text)))).toBe(true);
  });
  const found = [...document.querySelectorAll('tbody tr')].find((one) =>
    one.textContent.includes(text),
  );
  const button = found?.querySelector('button');
  if (!(button instanceof HTMLElement)) throw new Error(`No row ${text}`);
  fireEvent.click(button);
  return screen.findByRole('complementary');
}

/** Opens the form of a new subscription once the page has its choices. */
async function addForm() {
  const button = await screen.findByRole('button', { name: en.setup.subscriptions.add });
  await waitFor(() => {
    expect(button.hasAttribute('disabled')).toBe(false);
  });
  fireEvent.click(button);
}

describe('money', () => {
  it('writes 12600 cents as 126.00 USD and 1200000 so’m as 1,200,000 UZS (build plan 11.28)', () => {
    expect(moneyText('12600', 'USD', 'en')).toBe('126.00 USD');
    expect(moneyText('1200000', 'UZS', 'en')).toBe('1,200,000 UZS');
    expect(moneyText(7, 'USD', 'en')).toBe('0.07 USD');
    // Past a safe integer, from the text.
    expect(moneyText('99999999999999999', 'UZS', 'en')).toBe('99,999,999,999,999,999 UZS');
  });
});

describe('the subscriptions page', () => {
  it('shows the yearly cost per currency, never added together, and the columns of 03', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(
          listOf(
            [
              row(1, {
                branch: SOUTH,
                responsible: { ...OWNER, left: true },
              }),
              row(2, {
                currency: 'UZS',
                priceMinor: 1_200_000,
                price: '1200000',
                billing: 'yearly',
                nextRenewalOn: '2026-11-27',
                daysLeft: -1,
                mark: 'overdue',
              }),
            ],
            [
              { currency: 'UZS', minor: '1200000' },
              { currency: 'USD', minor: '12600' },
            ],
          ),
        ),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    renderApp('/setup/subscriptions');
    await screen.findByRole('heading', { name: en.setup.subscriptions.title });
    await waitFor(() => {
      expect(totalsShown()).toEqual(['1,200,000 UZS', '126.00 USD']);
    });
    await waitFor(() => {
      expect(cellsOf()).toHaveLength(2);
    });
    const [first, second] = cellsOf();
    expect(first).toEqual(
      expect.arrayContaining([
        'Service 1',
        'Provider 1',
        'South',
        'Business · 20 seats',
        `10.50 USD · ${en.setup.subscriptions.billing_monthly}`,
        en.setup.subscriptions.yes,
        `Ownerova Malika${en.setup.subscriptions.personLeft}`,
        en.setup.subscriptions.state_active,
      ]),
    );
    expect(first?.some((cell) => cell.includes(en.setup.subscriptions.mark_due_soon))).toBe(true);
    expect(second).toEqual(expect.arrayContaining([en.setup.subscriptions.wholeSchool]));
    expect(second?.some((cell) => cell.includes(en.setup.subscriptions.mark_overdue))).toBe(true);
    expect(second?.some((cell) => cell.includes('1 day ago'))).toBe(true);
  });

  it('opens on the active subscriptions, with the cancelled ones a click away (03)', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(
          listOf([
            row(1),
            row(2, { state: 'cancelled', endedOn: '2026-11-20', mark: null, daysLeft: null }),
          ]),
        ),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    renderApp('/setup/subscriptions');
    const names = () => cellsOf().map((cells) => cells[1]);
    await waitFor(() => {
      expect(names()).toEqual(['Service 1']);
    });
    expect(countsDrawn()).toBe(`${countText('active', 1)}·${countText('cancelled', 1)}`);
    fireEvent.click(countButton('cancelled', 1));
    await waitFor(() => {
      expect(names()).toEqual(['Service 2']);
    });
    expect(cellsOf()[0]).toEqual(
      expect.arrayContaining([
        en.setup.subscriptions.cancelledOn.replace('{{date}}', '20 November 2026'),
      ]),
    );
  });

  it('filters by branch and the whole school; the totals stay those of the school (decision 15)', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(listOf([row(1, { branch: SOUTH }), row(2)], [{ currency: 'USD', minor: '25200' }])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    renderApp(`/setup/subscriptions?f=${encodeURIComponent(JSON.stringify({ branch: SOUTH.id }))}`);
    await waitFor(() => {
      expect(cellsOf().map((cells) => cells[1])).toEqual(['Service 1']);
    });
    expect(totalsShown()).toEqual(['252.00 USD']);
  });

  it('adds a subscription: a one-time purchase hides the next renewal and sends none', async () => {
    let created = false;
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () => json(listOf(created ? [row(1)] : [row(9)])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
      'POST /api/setup/subscriptions': () => {
        created = true;
        return json(row(1), 201);
      },
    });
    renderApp('/setup/subscriptions');
    await addForm();
    const form = await screen.findByRole('form', { name: en.setup.subscriptions.add });
    fireEvent.change(within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.name}`)), {
      target: { value: 'Projector licence' },
    });
    fireEvent.change(within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.price}`)), {
      target: { value: '400000' },
    });
    expect(
      within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.nextRenewal}`)),
    ).toBeDefined();
    fireEvent.change(
      within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.billing}`)),
      { target: { value: 'one_time' } },
    );
    await waitFor(() => {
      expect(
        within(form).queryByLabelText(new RegExp(`^${en.setup.subscriptions.nextRenewal}`)),
      ).toBeNull();
    });
    expect(within(form).getAllByText(en.setup.subscriptions.noSecrets).length).toBe(2);
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/setup/subscriptions')).toBe(true);
    });
    expect(calls.find((call) => call.route === 'POST /api/setup/subscriptions')?.body).toEqual({
      name: 'Projector licence',
      provider: null,
      website: null,
      purpose: null,
      branchId: null,
      planName: null,
      seats: null,
      currency: 'UZS',
      price: '400000',
      billing: 'one_time',
      startsOn: '2026-11-28',
      nextRenewalOn: null,
      autoRenews: true,
      responsibleStaffId: null,
      accountEmail: null,
      notes: null,
    });
  });

  it('refuses a USD price with three decimals in the form, sending nothing', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () => json(listOf([row(9)])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    renderApp('/setup/subscriptions');
    await addForm();
    const form = await screen.findByRole('form', { name: en.setup.subscriptions.add });
    fireEvent.change(within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.name}`)), {
      target: { value: 'Hosting' },
    });
    fireEvent.change(
      within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.currency}`)),
      { target: { value: 'USD' } },
    );
    fireEvent.change(within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.price}`)), {
      target: { value: '10.505' },
    });
    fireEvent.change(
      within(form).getByLabelText(new RegExp(`^${en.setup.subscriptions.nextRenewal}`)),
      { target: { value: '2026-12-28' } },
    );
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(
        within(form)
          .getByLabelText(new RegExp(`^${en.setup.subscriptions.price}`))
          .getAttribute('aria-invalid'),
      ).toBe('true');
    });
    expect(calls.some((call) => call.route === 'POST /api/setup/subscriptions')).toBe(false);
  });

  it('marks a subscription renewed with its version, after naming the new date', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(listOf([row(1, { nextRenewalOn: '2027-01-31', version: 4 })])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
      [`POST /api/setup/subscriptions/${uid(101)}/renewed`]: () =>
        json(row(1, { nextRenewalOn: '2027-02-28', version: 5 })),
    });
    renderApp('/setup/subscriptions');
    const panel = await openRow('Service 1');
    fireEvent.click(await panelAction(panel, en.setup.subscriptions.renewed));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('31 January 2027');
    expect(dialog.textContent).toContain('28 February 2027');
    fireEvent.click(within(dialog).getByRole('button', { name: en.setup.subscriptions.renewed }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `POST /api/setup/subscriptions/${uid(101)}/renewed`)
          ?.body,
      ).toEqual({ version: 4 });
    });
  });

  it('cancels a subscription with its end date and restores a cancelled one', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(
          listOf([
            row(1, { version: 2 }),
            row(2, { state: 'cancelled', endedOn: '2026-11-20', version: 3 }),
          ]),
        ),
      'GET /api/setup/subscriptions/choices': () => json(choices),
      [`POST /api/setup/subscriptions/${uid(101)}/cancel`]: () =>
        json(row(1, { state: 'cancelled' })),
      [`POST /api/setup/subscriptions/${uid(102)}/restore`]: () => json(row(2)),
    });
    renderApp(`/setup/subscriptions?f=${encodeURIComponent(JSON.stringify({ state: '*' }))}`);
    let panel = await openRow('Service 1');
    fireEvent.click(await panelAction(panel, en.setup.subscriptions.cancel));
    const cancelDialog = await screen.findByRole('dialog');
    const endField = within(cancelDialog).getByLabelText(
      new RegExp(`^${en.setup.subscriptions.endedOn}`),
    );
    // Today in the branch by default; the date chosen is the one sent.
    expect((endField as HTMLInputElement).value).toBe('2026-11-28');
    fireEvent.change(endField, { target: { value: '2026-11-30' } });
    fireEvent.click(
      within(cancelDialog).getByRole('button', { name: en.setup.subscriptions.cancel }),
    );
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `POST /api/setup/subscriptions/${uid(101)}/cancel`)
          ?.body,
      ).toEqual({ version: 2, endedOn: '2026-11-30' });
    });
    panel = await openRow('Service 2');
    // No form for a cancelled one.
    expect(within(panel).queryByRole('form')).toBeNull();
    fireEvent.click(await panelAction(panel, en.setup.subscriptions.restore));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: en.setup.subscriptions.restore }));
    await waitFor(() => {
      expect(
        calls.find((call) => call.route === `POST /api/setup/subscriptions/${uid(102)}/restore`)
          ?.body,
      ).toEqual({ version: 3 });
    });
  });

  it('cancels the ticked subscriptions, each with its version, and names a refused one', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(
          listOf([
            row(1, { version: 2 }),
            row(2, { version: 5, startsOn: '2026-12-01', nextRenewalOn: '2027-01-01' }),
          ]),
        ),
      'GET /api/setup/subscriptions/choices': () => json(choices),
      [`POST /api/setup/subscriptions/${uid(101)}/cancel`]: () =>
        json(row(1, { state: 'cancelled' })),
      [`POST /api/setup/subscriptions/${uid(102)}/cancel`]: () =>
        json({ error: { code: 'subscription_changed', message: 'x', requestId: 'r' } }, 409),
    });
    renderApp('/setup/subscriptions');
    await waitFor(() => {
      expect(cellsOf()).toHaveLength(2);
    });
    for (const box of document.querySelectorAll('tbody input[type="checkbox"]')) {
      fireEvent.click(box);
    }
    const [bulk] = await screen.findAllByRole('button', {
      name: en.setup.subscriptions.bulkCancel,
    });
    if (bulk === undefined) throw new Error('No bulk Cancel');
    fireEvent.click(bulk);
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: en.setup.subscriptions.bulkCancel }),
    );
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        en.setup.subscriptions.bulkRefused.replace('{{names}}', 'Service 2'),
      );
    });
    // Each with its own version; one starting later ends on its start date.
    expect(
      calls.find((call) => call.route === `POST /api/setup/subscriptions/${uid(101)}/cancel`)?.body,
    ).toEqual({ version: 2, endedOn: '2026-11-28' });
    expect(
      calls.find((call) => call.route === `POST /api/setup/subscriptions/${uid(102)}/cancel`)?.body,
    ).toEqual({ version: 5, endedOn: '2026-12-01' });
  });

  it('searches by name or provider, and filters the whole school', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/setup/subscriptions': () =>
        json(listOf([row(1, { branch: SOUTH }), row(2, { provider: 'Cloudhost' }), row(3)])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    const { router } = renderApp('/setup/subscriptions');
    const names = () => cellsOf().map((cells) => cells[1]);
    await waitFor(() => {
      expect(names()).toHaveLength(3);
    });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cloudhost' } });
    await waitFor(() => {
      expect(names()).toEqual(['Service 2']);
    });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Service 3' } });
    await waitFor(() => {
      expect(names()).toEqual(['Service 3']);
    });
    void router.navigate({
      to: '/setup/subscriptions',
      search: { f: { branch: 'school' } },
    });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    await waitFor(() => {
      expect(names()).toEqual(['Service 2', 'Service 3']);
    });
  });

  it('speaks Russian', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session('ru')),
      'GET /api/setup/subscriptions': () =>
        json(listOf([row(1)], [{ currency: 'USD', minor: '12600' }])),
      'GET /api/setup/subscriptions/choices': () => json(choices),
    });
    renderApp('/setup/subscriptions', 'ru');
    expect(
      await screen.findByRole('heading', { name: ru.setup.subscriptions.title }),
    ).toBeDefined();
    expect(await screen.findByText(ru.setup.subscriptions.yearly)).toBeDefined();
  });

  it('refuses the page to a Principal (03: "No other role sees it")', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session('en', 'principal')),
    });
    renderApp('/setup/subscriptions');
    await waitFor(() => {
      expect(document.body.textContent).toContain(en.problems.noAccessTitle);
    });
    expect(calls.some((call) => call.route.startsWith('GET /api/setup/subscriptions'))).toBe(false);
  });
});
