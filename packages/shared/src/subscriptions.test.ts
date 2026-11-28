import { describe, expect, it } from 'vitest';
import {
  daysFrom,
  nextRenewalAfter,
  priceMinorOf,
  priceTextOf,
  renewalMark,
  SUBSCRIPTION_NAME_MAX_LENGTH,
  SUBSCRIPTION_NOTES_MAX_LENGTH,
  SUBSCRIPTION_PRICE_MINOR_MAX,
  subscriptionCancelSchema,
  subscriptionEditSchema,
  subscriptionRecordSchema,
  type SubscriptionRecordInput,
} from './index.js';

// 03, Subscriptions, and its cases (task 11.28).

const monthly: SubscriptionRecordInput = {
  name: 'Office suite',
  provider: '',
  website: '',
  purpose: '',
  branchId: null,
  planName: '',
  seats: null,
  currency: 'USD',
  price: '10.50',
  billing: 'monthly',
  startsOn: '2026-09-01',
  nextRenewalOn: '2026-12-01',
  autoRenews: true,
  responsibleStaffId: null,
  accountEmail: '',
  notes: '',
};

function issuesOf(record: unknown): string[] {
  const parsed = subscriptionRecordSchema.safeParse(record);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
}

describe('the price', () => {
  it('reads a USD price with up to two decimals as cents, digit by digit', () => {
    expect(priceMinorOf('10.50', 'USD')).toBe(1050);
    expect(priceMinorOf('10.5', 'USD')).toBe(1050);
    expect(priceMinorOf('10', 'USD')).toBe(1000);
    expect(priceMinorOf('0', 'USD')).toBe(0);
    expect(priceMinorOf('0.07', 'USD')).toBe(7);
    expect(priceMinorOf('007.10', 'USD')).toBe(710);
  });

  it('refuses a USD price with three decimal places (03)', () => {
    expect(priceMinorOf('10.505', 'USD')).toBeNull();
  });

  it('refuses a UZS price with any decimal places (03)', () => {
    expect(priceMinorOf('1200000', 'UZS')).toBe(1_200_000);
    expect(priceMinorOf('1000.5', 'UZS')).toBeNull();
    expect(priceMinorOf('1000.00', 'UZS')).toBeNull();
  });

  it('refuses a comma, a sign, letters, spaces and an empty text', () => {
    for (const text of ['10,50', '-1', '+1', '1e3', '10.', '.5', '1 000', '', 'ten']) {
      expect(priceMinorOf(text, 'USD'), text).toBeNull();
    }
  });

  it('refuses a price past the bound of the database check', () => {
    expect(priceMinorOf(String(SUBSCRIPTION_PRICE_MINOR_MAX), 'UZS')).toBe(
      SUBSCRIPTION_PRICE_MINOR_MAX,
    );
    expect(priceMinorOf(String(SUBSCRIPTION_PRICE_MINOR_MAX + 1), 'UZS')).toBeNull();
    expect(priceMinorOf('9999999999.99', 'USD')).toBe(SUBSCRIPTION_PRICE_MINOR_MAX);
    expect(priceMinorOf('10000000000.00', 'USD')).toBeNull();
  });

  it('writes minor units back as the text of the currency', () => {
    expect(priceTextOf(1050, 'USD')).toBe('10.50');
    expect(priceTextOf(7, 'USD')).toBe('0.07');
    expect(priceTextOf(0, 'USD')).toBe('0.00');
    expect(priceTextOf('12600', 'USD')).toBe('126.00');
    expect(priceTextOf(1_200_000, 'UZS')).toBe('1200000');
    expect(priceTextOf('99999999999999999', 'UZS')).toBe('99999999999999999');
  });
});

describe('the record', () => {
  it('takes a monthly subscription and makes empty texts null', () => {
    const parsed = subscriptionRecordSchema.parse(monthly);
    expect(parsed.provider).toBeNull();
    expect(parsed.website).toBeNull();
    expect(parsed.accountEmail).toBeNull();
  });

  it('refuses a monthly subscription with the next renewal on or before the start date (03)', () => {
    expect(issuesOf({ ...monthly, nextRenewalOn: '2026-09-01' })).toEqual(['nextRenewalOn']);
    expect(issuesOf({ ...monthly, nextRenewalOn: '2026-08-31' })).toEqual(['nextRenewalOn']);
    expect(issuesOf({ ...monthly, nextRenewalOn: '2026-09-02' })).toEqual([]);
  });

  it('refuses a monthly or yearly subscription without a next renewal', () => {
    expect(issuesOf({ ...monthly, nextRenewalOn: null })).toEqual(['nextRenewalOn']);
    expect(issuesOf({ ...monthly, billing: 'yearly', nextRenewalOn: null })).toEqual([
      'nextRenewalOn',
    ]);
  });

  it('refuses a one-time purchase sent with a next renewal date (03)', () => {
    expect(issuesOf({ ...monthly, billing: 'one_time' })).toEqual(['nextRenewalOn']);
    expect(issuesOf({ ...monthly, billing: 'one_time', nextRenewalOn: null })).toEqual([]);
  });

  it('refuses the price of the wrong form for its currency, on the price', () => {
    expect(issuesOf({ ...monthly, price: '10.505' })).toEqual(['price']);
    expect(issuesOf({ ...monthly, currency: 'UZS', price: '10.50' })).toEqual(['price']);
  });

  it('keeps the bounds of the name and the notes (03)', () => {
    expect(issuesOf({ ...monthly, name: 'x'.repeat(SUBSCRIPTION_NAME_MAX_LENGTH) })).toEqual([]);
    expect(issuesOf({ ...monthly, name: 'x'.repeat(SUBSCRIPTION_NAME_MAX_LENGTH + 1) })).toEqual([
      'name',
    ]);
    expect(issuesOf({ ...monthly, name: '   ' })).toEqual(['name']);
    expect(issuesOf({ ...monthly, notes: 'x'.repeat(SUBSCRIPTION_NOTES_MAX_LENGTH + 1) })).toEqual([
      'notes',
    ]);
  });

  it('refuses seats below 1 or not whole, a website without http(s) and an email without @', () => {
    expect(issuesOf({ ...monthly, seats: 0 })).toEqual(['seats']);
    expect(issuesOf({ ...monthly, seats: 1.5 })).toEqual(['seats']);
    expect(issuesOf({ ...monthly, seats: 1 })).toEqual([]);
    expect(issuesOf({ ...monthly, website: 'example.com' })).toEqual(['website']);
    expect(issuesOf({ ...monthly, website: 'https://example.com/plan' })).toEqual([]);
    expect(issuesOf({ ...monthly, accountEmail: 'office' })).toEqual(['accountEmail']);
    expect(issuesOf({ ...monthly, accountEmail: 'office@example.com' })).toEqual([]);
  });

  it('refuses a field it does not know', () => {
    expect(issuesOf({ ...monthly, password: 'x' })).toEqual(['']);
  });

  it('asks the version on an edit and on a cancel', () => {
    expect(subscriptionEditSchema.safeParse(monthly).success).toBe(false);
    expect(subscriptionEditSchema.safeParse({ ...monthly, version: 1 }).success).toBe(true);
    expect(subscriptionCancelSchema.safeParse({ endedOn: '2026-12-01' }).success).toBe(false);
  });
});

describe('Renewed', () => {
  it('moves a monthly renewal of 31 January to the last day of February (03)', () => {
    expect(nextRenewalAfter('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(nextRenewalAfter('2028-01-31', 'monthly')).toBe('2028-02-29');
  });

  it('keeps no memory of an earlier day (plan decision 7)', () => {
    expect(nextRenewalAfter('2027-02-28', 'monthly')).toBe('2027-03-28');
  });

  it('moves across the end of a year and cuts 31 to 30', () => {
    expect(nextRenewalAfter('2026-12-15', 'monthly')).toBe('2027-01-15');
    expect(nextRenewalAfter('2027-03-31', 'monthly')).toBe('2027-04-30');
  });

  it('moves a yearly renewal one year, 29 February to 28 February', () => {
    expect(nextRenewalAfter('2027-06-01', 'yearly')).toBe('2028-06-01');
    expect(nextRenewalAfter('2028-02-29', 'yearly')).toBe('2029-02-28');
  });

  it('has nothing for a one-time purchase', () => {
    expect(nextRenewalAfter('2027-06-01', 'one_time')).toBeNull();
  });
});

describe('the renewal marks', () => {
  it('counts the days between two school dates', () => {
    expect(daysFrom('2026-11-28', '2026-11-28')).toBe(0);
    expect(daysFrom('2026-11-28', '2026-12-28')).toBe(30);
    expect(daysFrom('2026-11-28', '2026-11-27')).toBe(-1);
    expect(daysFrom('2027-03-27', '2027-03-29')).toBe(2);
  });

  it('marks overdue before today, due soon from today to today + 30, none after (03)', () => {
    expect(renewalMark('2026-11-28', '2026-11-27')).toBe('overdue');
    expect(renewalMark('2026-11-28', '2026-11-28')).toBe('due_soon');
    expect(renewalMark('2026-11-28', '2026-12-28')).toBe('due_soon');
    expect(renewalMark('2026-11-28', '2026-12-29')).toBeNull();
  });
});
