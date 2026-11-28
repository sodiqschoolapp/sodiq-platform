import { z } from 'zod';
import { schoolDateSchema } from './academic-year.js';
import type { RequiredWhen } from './required-when.js';

/**
 * The school's subscriptions (`docs/spec/03-school-setup.md`, Subscriptions; task 11.28, pull
 * request #406; the owner's spec change of 28 November 2026). "The Super Admin keeps one list of
 * what the school pays for regularly. It is a record only: the platform pays nothing, contacts no
 * provider, and no other screen reads the list. No other role sees it."
 *
 * The bounds are those of the checks of `subscriptions` (0192); `03` gives the name's and the
 * notes' bounds, the others are plan decision 11.
 */

export const SUBSCRIPTION_NAME_MAX_LENGTH = 100;
export const SUBSCRIPTION_PROVIDER_MAX_LENGTH = 100;
export const SUBSCRIPTION_WEBSITE_MAX_LENGTH = 500;
export const SUBSCRIPTION_PURPOSE_MAX_LENGTH = 500;
export const SUBSCRIPTION_PLAN_MAX_LENGTH = 100;
export const SUBSCRIPTION_SEATS_MAX = 100_000;
export const SUBSCRIPTION_EMAIL_MAX_LENGTH = 254;
export const SUBSCRIPTION_NOTES_MAX_LENGTH = 1000;
/** The largest price in minor units (so'm or cents), the check of `price_minor`. */
export const SUBSCRIPTION_PRICE_MINOR_MAX = 999_999_999_999;
/** `03`: "A renewal in the next 30 days is marked as due soon". */
export const SUBSCRIPTION_DUE_SOON_DAYS = 30;

export const SUBSCRIPTION_CURRENCIES = ['UZS', 'USD'] as const;
export type SubscriptionCurrency = (typeof SUBSCRIPTION_CURRENCIES)[number];

export const SUBSCRIPTION_BILLINGS = ['monthly', 'yearly', 'one_time'] as const;
export type SubscriptionBilling = (typeof SUBSCRIPTION_BILLINGS)[number];

export const SUBSCRIPTION_MARKS = ['due_soon', 'overdue'] as const;
export type SubscriptionMark = (typeof SUBSCRIPTION_MARKS)[number];

export const SUBSCRIPTION_STATES = ['active', 'cancelled'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

/** Digits after the point a price may have: whole so'm, cents of a dollar (`03`). */
const MINOR_DIGITS: Readonly<Record<SubscriptionCurrency, 0 | 2>> = { UZS: 0, USD: 2 };

/**
 * The price typed for a currency as a whole number of minor units, read digit by digit and never
 * through a JS number (plan decision 4): "10.50" USD is 1050, "1200000" UZS is 1200000. `null`
 * when the text is not a price of that currency: a comma, a sign, letters, three decimals of USD,
 * any decimals of UZS (`03`, the case of decimal places), or above the bound.
 */
export function priceMinorOf(text: string, currency: SubscriptionCurrency): number | null {
  const digits = MINOR_DIGITS[currency];
  const pattern = digits === 0 ? /^(\d+)$/ : /^(\d+)(?:\.(\d{1,2}))?$/;
  const found = pattern.exec(text);
  if (found === null) {
    return null;
  }
  const whole = (found[1] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = (found[2] ?? '').padEnd(digits, '0');
  const minor = BigInt(whole + fraction);
  return minor <= BigInt(SUBSCRIPTION_PRICE_MINOR_MAX) ? Number(minor) : null;
}

/**
 * Minor units as the decimal text of the currency, without grouping: 1050 USD is "10.50", 1200000
 * UZS is "1200000". Takes the text a total is answered in, too (it may be past a safe integer).
 */
export function priceTextOf(minor: number | string, currency: SubscriptionCurrency): string {
  const text = BigInt(minor).toString();
  const digits = MINOR_DIGITS[currency];
  if (digits === 0) {
    return text;
  }
  const padded = text.padStart(digits + 1, '0');
  return `${padded.slice(0, -digits)}.${padded.slice(-digits)}`;
}

/** The yearly count of a billing (`03`: "a monthly price counts 12 times, a yearly price once, a one-time purchase not at all"). */
export const BILLING_TIMES_A_YEAR: Readonly<Record<SubscriptionBilling, number>> = {
  monthly: 12,
  yearly: 1,
  one_time: 0,
};

function partsOf(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year ?? 0, month ?? 0, day ?? 0];
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateText(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The next renewal after "Renewed" (`03`: "moves the next renewal forward by one billing period";
 * "when the day does not exist in the next month, its last day is taken"): one month or one year
 * from the stored date, the day cut to the last of the month. It keeps no memory of an earlier day
 * (31 January → 28 February → 28 March; plan decision 7). `null` for a one-time purchase.
 */
export function nextRenewalAfter(date: string, billing: SubscriptionBilling): string | null {
  if (billing === 'one_time') {
    return null;
  }
  const [year, month, day] = partsOf(date);
  const months = billing === 'monthly' ? 1 : 12;
  const index = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  return dateText(nextYear, nextMonth, Math.min(day, daysInMonth(nextYear, nextMonth)));
}

/** Whole days from one school date to another (negative when `to` is earlier). */
export function daysFrom(from: string, to: string): number {
  const [fy, fm, fd] = partsOf(from);
  const [ty, tm, td] = partsOf(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/**
 * The mark of a next renewal on a day (`03`: "A renewal in the next 30 days is marked as due
 * soon, and a past one as overdue"; plan decision 6): overdue before today, due soon from today to
 * today + 30, none after.
 */
export function renewalMark(today: string, nextRenewalOn: string): SubscriptionMark | null {
  const days = daysFrom(today, nextRenewalOn);
  if (days < 0) {
    return 'overdue';
  }
  return days <= SUBSCRIPTION_DUE_SOON_DAYS ? 'due_soon' : null;
}

/** An optional text field: empty means "none", stored as `null`. */
const optionalText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((text) => (text === '' ? null : text))
    .nullable();

const websiteSchema = z
  .string()
  .trim()
  .max(SUBSCRIPTION_WEBSITE_MAX_LENGTH)
  .transform((text) => (text === '' ? null : text))
  .pipe(
    z
      .string()
      .regex(/^https?:\/\/\S+$/i, {
        message: 'A web address that starts with http:// or https://.',
      })
      .nullable(),
  )
  .nullable();

const emailSchema = z
  .string()
  .trim()
  .max(SUBSCRIPTION_EMAIL_MAX_LENGTH)
  .transform((text) => (text === '' ? null : text))
  .pipe(
    z
      .string()
      .min(3)
      .regex(/^[^@\s]+@[^@\s]+$/, { message: 'An email address.' })
      .nullable(),
  )
  .nullable();

const subscriptionFields = {
  name: z.string().trim().min(1).max(SUBSCRIPTION_NAME_MAX_LENGTH),
  provider: optionalText(SUBSCRIPTION_PROVIDER_MAX_LENGTH),
  website: websiteSchema,
  purpose: optionalText(SUBSCRIPTION_PURPOSE_MAX_LENGTH),
  /** `null`: the whole school (`03`, "the default"). */
  branchId: z.uuid().nullable(),
  planName: optionalText(SUBSCRIPTION_PLAN_MAX_LENGTH),
  seats: z.number().int().min(1).max(SUBSCRIPTION_SEATS_MAX).nullable(),
  currency: z.enum(SUBSCRIPTION_CURRENCIES),
  /** The price per billing period as typed, a point for decimals: "10.50". */
  price: z.string().trim().min(1).max(20),
  billing: z.enum(SUBSCRIPTION_BILLINGS),
  startsOn: schoolDateSchema,
  /** Required for monthly and yearly, after the start date; `null` for a one-time purchase. */
  nextRenewalOn: schoolDateSchema.nullable(),
  autoRenews: z.boolean(),
  responsibleStaffId: z.uuid().nullable(),
  accountEmail: emailSchema,
  notes: optionalText(SUBSCRIPTION_NOTES_MAX_LENGTH),
};

type Fields = {
  currency: SubscriptionCurrency;
  price: string;
  billing: SubscriptionBilling;
  startsOn: string;
  nextRenewalOn: string | null;
};

/** The rules between fields (`03`, Subscriptions, and its cases), with the field each names. */
function checkFields(record: Fields, context: z.RefinementCtx): void {
  if (priceMinorOf(record.price, record.currency) === null) {
    context.addIssue({
      code: 'custom',
      path: ['price'],
      message:
        record.currency === 'UZS'
          ? 'Whole so’m, 0 or more, without a point or a comma.'
          : 'Dollars, 0 or more, with at most two decimal places after a point.',
    });
  }
  if (record.billing === 'one_time') {
    if (record.nextRenewalOn !== null) {
      context.addIssue({
        code: 'custom',
        path: ['nextRenewalOn'],
        message: 'A one-time purchase has no next renewal.',
      });
    }
  } else if (record.nextRenewalOn === null) {
    context.addIssue({
      code: 'custom',
      path: ['nextRenewalOn'],
      message: 'A monthly or yearly subscription needs its next renewal.',
    });
  } else if (record.nextRenewalOn <= record.startsOn) {
    context.addIssue({
      code: 'custom',
      path: ['nextRenewalOn'],
      message: 'The next renewal comes after the start date.',
    });
  }
}

/** What the Super Admin types to add a subscription. */
export const subscriptionRecordSchema = z.strictObject(subscriptionFields).superRefine(checkFields);

export type SubscriptionRecord = z.infer<typeof subscriptionRecordSchema>;
export type SubscriptionRecordInput = z.input<typeof subscriptionRecordSchema>;

/** What the subscription schemas require only in some states (task 11.18): the next renewal of a monthly or yearly one. */
export const subscriptionRecordRequiredWhen: RequiredWhen = {
  nextRenewalOn: (values) => values.billing === 'monthly' || values.billing === 'yearly',
};

/** An edit: the whole record and the version read (plan decision 9). */
export const subscriptionEditSchema = z
  .strictObject({ ...subscriptionFields, version: z.number().int().min(1) })
  .superRefine(checkFields);

export type SubscriptionEdit = z.infer<typeof subscriptionEditSchema>;

/** "Renewed" and "Restore": the version read. */
export const subscriptionVersionSchema = z.strictObject({ version: z.number().int().min(1) });

export type SubscriptionVersion = z.infer<typeof subscriptionVersionSchema>;

/** "Cancel": the version read and the end date (plan decision 8). */
export const subscriptionCancelSchema = z.strictObject({
  version: z.number().int().min(1),
  endedOn: schoolDateSchema,
});

export type SubscriptionCancel = z.infer<typeof subscriptionCancelSchema>;

export const subscriptionParamsSchema = z.strictObject({ id: z.uuid() });

export type SubscriptionParams = z.infer<typeof subscriptionParamsSchema>;

/** A person who may be chosen as responsible, or one kept on a subscription. */
export const subscriptionPersonSchema = z.object({
  staffRecordId: z.uuid(),
  staffId: z.string().nullable(),
  firstName: z.string(),
  lastName: z.string(),
  /** Out of the school for good (`03`: "shown with a mark that they left"). */
  left: z.boolean(),
  /** Inactive (on leave) today (plan decision 16). */
  inactive: z.boolean(),
});

export type SubscriptionPerson = z.infer<typeof subscriptionPersonSchema>;

/**
 * The branch of a subscription. Branches are never archived in this platform (no route archives
 * one), so `03`'s case "A branch is archived" holds as the branch is simply kept (build decision 1).
 */
export const subscriptionBranchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export type SubscriptionBranch = z.infer<typeof subscriptionBranchSchema>;

/** One subscription as read. */
export const subscriptionSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  provider: z.string().nullable(),
  website: z.string().nullable(),
  purpose: z.string().nullable(),
  branch: subscriptionBranchSchema.nullable(),
  planName: z.string().nullable(),
  seats: z.number().int().nullable(),
  currency: z.enum(SUBSCRIPTION_CURRENCIES),
  /** The price per period in minor units (so'm or cents). */
  priceMinor: z.number().int(),
  /** The same price as the decimal text the form shows ("10.50"). */
  price: z.string(),
  billing: z.enum(SUBSCRIPTION_BILLINGS),
  startsOn: schoolDateSchema,
  nextRenewalOn: schoolDateSchema.nullable(),
  /** Days from today to the next renewal, for an active one with a renewal; `null` otherwise. */
  daysLeft: z.number().int().nullable(),
  /** Due soon or overdue, for an active one only (`03`, the cancelled case). */
  mark: z.enum(SUBSCRIPTION_MARKS).nullable(),
  autoRenews: z.boolean(),
  responsible: subscriptionPersonSchema.nullable(),
  accountEmail: z.string().nullable(),
  notes: z.string().nullable(),
  state: z.enum(SUBSCRIPTION_STATES),
  endedOn: schoolDateSchema.nullable(),
  version: z.number().int(),
});

export type Subscription = z.infer<typeof subscriptionSchema>;

/** One yearly total: the minor units as text, never added across currencies (`03`). */
export const subscriptionTotalSchema = z.object({
  currency: z.enum(SUBSCRIPTION_CURRENCIES),
  minor: z.string().regex(/^\d+$/),
});

export type SubscriptionTotal = z.infer<typeof subscriptionTotalSchema>;

export const subscriptionListSchema = z.object({
  /** Today in the time zone of the branch of the request (plan decision 6). */
  today: schoolDateSchema,
  rows: z.array(subscriptionSchema),
  /** The yearly cost of the active subscriptions, one per currency, in the order of `SUBSCRIPTION_CURRENCIES`. */
  yearlyTotals: z.array(subscriptionTotalSchema),
});

export type SubscriptionList = z.infer<typeof subscriptionListSchema>;

/** What the side panel offers: the school's branches (not the hidden monitoring one) and active staff of every branch (plan decisions 10 and 16). */
export const subscriptionChoicesSchema = z.object({
  branches: z.array(z.object({ id: z.uuid(), name: z.string() })),
  people: z.array(subscriptionPersonSchema),
});

export type SubscriptionChoices = z.infer<typeof subscriptionChoicesSchema>;
