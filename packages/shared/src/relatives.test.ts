import { describe, expect, it } from 'vitest';
import {
  RELATIONSHIPS,
  RELATIVE_EXTRA_PHONES_MAX,
  relativeEditSchema,
  relativeFindQuerySchema,
  responsibleChangeSchema,
  responsibleTargetSchema,
  receivesNotices,
  relativeListQuerySchema,
  relativeNameKey,
  relativeRecordSchema,
  relativeUnlinkSchema,
  smsCapable,
  studentRelativesInputSchema,
} from './relatives.js';
import { studentCreateSchema } from './students.js';

const newLink = (phone: string | null, mainContact: boolean) => ({
  kind: 'new',
  relative: { fullName: 'Dilfuza Saidova', phone, workplace: '', email: '' },
  relationship: 'mother',
  mainContact,
  portalAccess: true,
  receivesNotices: true,
});

// Task 2.5a (pull request #72): the relative record and its links, as the
// database keeps them (db/migrations/0036). All names are invented.
describe('relative records', () => {
  it('stores a name as typed on the document, Latin or Cyrillic, and folds it for search', () => {
    const parsed = relativeRecordSchema.parse({
      fullName: '  Gʻulom  Oʻtkirov ',
      phone: '+998 90 123-45-67',
      workplace: '  Toshkent shahar shifoxonasi ',
      email: ' A.Otkirov@Example.UZ ',
    });
    expect(parsed).toEqual({
      extraPhones: [],
      fullName: 'Gʻulom Oʻtkirov',
      phone: '+998901234567',
      workplace: 'Toshkent shahar shifoxonasi',
      email: 'a.otkirov@example.uz',
    });
    expect(relativeRecordSchema.parse({ ...parsed, fullName: 'Гулом Ўткиров' }).fullName).toBe(
      'Гулом Ўткиров',
    );
    expect(relativeNameKey('Gʻulom Oʻtkirov')).toBe(relativeNameKey('Гулом Ўткиров'));
  });

  it('refuses a mixed script, an empty name and one past 120 letters', () => {
    for (const fullName of ['Gulom Ўткиров', ' ', `A${'a'.repeat(120)}`, 'Gulom 2']) {
      expect(
        relativeRecordSchema.safeParse({ fullName, phone: null, workplace: '', email: '' }).success,
        fullName,
      ).toBe(false);
    }
  });

  it('takes "no phone of their own" as an empty phone and refuses a phone without its code', () => {
    expect(
      relativeRecordSchema.parse({
        fullName: 'Aziz Karimov',
        phone: null,
        workplace: '',
        email: '',
      }).phone,
    ).toBeNull();
    expect(
      relativeRecordSchema.safeParse({
        fullName: 'Aziz Karimov',
        phone: '+1234',
        workplace: '',
        email: '',
      }).success,
    ).toBe(false);
    // Nine digits alone are an Uzbek number since task 3.5b (H25, decision 7).
    expect(
      relativeRecordSchema.parse({
        fullName: 'Aziz Karimov',
        phone: '901234567',
        workplace: '',
        email: '',
      }).phone,
    ).toBe('+998901234567');
  });

  it('keeps the relationships of the database', () => {
    expect(RELATIONSHIPS).toEqual([
      'father',
      'mother',
      'grandfather',
      'grandmother',
      'uncle',
      'aunt',
      'brother',
      'sister',
      'guardian',
      'other',
    ]);
  });
});

describe('the SMS warning (answer 24)', () => {
  it('passes a Uzbek mobile number only', () => {
    expect(smsCapable('+998901234567')).toBe(true);
    expect(smsCapable('+998991234567')).toBe(true);
    // A landline of Tashkent, a short number and foreign numbers.
    for (const phone of ['+998712345678', '+99890123456', '+79161234567', '+447700900123']) {
      expect(smsCapable(phone), phone).toBe(false);
    }
  });
});

describe('notices (task 11.32, decision 6)', () => {
  it('follow the switch alone: a phone is not needed', () => {
    expect(receivesNotices({ receivesNotices: true })).toBe(true);
    expect(receivesNotices({ receivesNotices: false })).toBe(false);
  });
});

describe('the relatives of a new student (04, Relatives are optional)', () => {
  it('wants exactly one main contact, and takes an empty list', () => {
    expect(studentRelativesInputSchema.safeParse([newLink('+998901234567', true)]).success).toBe(
      true,
    );
    // No relative is allowed (owner, 7 November 2026).
    expect(studentRelativesInputSchema.safeParse([]).success).toBe(true);
    expect(studentRelativesInputSchema.safeParse([newLink('+998901234567', false)]).success).toBe(
      false,
    );
    expect(
      studentRelativesInputSchema.safeParse([
        newLink('+998901234567', true),
        newLink('+998901234568', true),
      ]).success,
    ).toBe(false);
  });

  it('refuses a phone or a person given twice, and takes two relatives with no phone', () => {
    expect(
      studentRelativesInputSchema.safeParse([
        newLink('+998901234567', true),
        newLink('+998901234567', false),
      ]).success,
    ).toBe(false);
    const existing = {
      kind: 'existing',
      relativeId: '0192b2a4-0000-7000-8000-000000000001',
      phone: '+998901234569',
      relationship: 'father',
      mainContact: false,
      portalAccess: true,
      receivesNotices: true,
    };
    expect(
      studentRelativesInputSchema.safeParse([
        newLink('+998901234567', true),
        existing,
        { ...existing, phone: '+998901234570' },
      ]).success,
    ).toBe(false);
    expect(
      studentRelativesInputSchema.safeParse([newLink(null, true), newLink(null, false), existing])
        .success,
    ).toBe(true);
  });

  it('is a field of the create of a student', () => {
    const shape = studentCreateSchema.safeParse({});
    expect(shape.error?.issues.some((issue) => issue.path[0] === 'relatives')).toBe(true);
  });
});

describe('the unlink and the list query', () => {
  it('names the next main contact or none', () => {
    expect(relativeUnlinkSchema.safeParse({ newMainContactId: null }).success).toBe(true);
    expect(relativeUnlinkSchema.safeParse({}).success).toBe(false);
  });

  it('takes a phone typed with spaces and a part of one', () => {
    expect(relativeListQuerySchema.parse({ phone: '+998 90 12' }).phone).toBe('+9989012');
    expect(relativeListQuerySchema.safeParse({ phone: 'abc' }).success).toBe(false);
  });
});

// Task 2.5b-2 (pull request #74): extra phones (decisions 2 and 4) and the mark
// "same person" (decision 4), as the database keeps them (db/migrations/0038).
describe('extra phones and the mark "same person"', () => {
  const record = (extraPhones?: unknown) => ({
    fullName: 'Dilfuza Saidova',
    phone: '+998901112233',
    workplace: '',
    email: '',
    ...(extraPhones === undefined ? {} : { extraPhones }),
  });

  it('takes up to RELATIVE_EXTRA_PHONES_MAX extra phones, typed with spaces, none by default', () => {
    expect(RELATIVE_EXTRA_PHONES_MAX).toBe(3);
    expect(relativeRecordSchema.parse(record()).extraPhones).toEqual([]);
    expect(
      relativeRecordSchema.parse(record(['+998 71 123-45-67', '+12025550147', '+998901112244']))
        .extraPhones,
    ).toEqual(['+998711234567', '+12025550147', '+998901112244']);
    // The main phone repeated is no refusal (decision 4 of the review).
    expect(relativeRecordSchema.safeParse(record(['+998901112233'])).success).toBe(true);
  });

  it('refuses a fourth extra phone, a bad shape and a phone given twice', () => {
    const four = ['+998901110001', '+998901110002', '+998901110003', '+998901110004'];
    expect(relativeRecordSchema.safeParse(record(four)).success).toBe(false);
    expect(relativeRecordSchema.safeParse(record(['12345'])).success).toBe(false);
    expect(
      relativeRecordSchema.safeParse(record(['+998901110001', '+998 90 111 00 01'])).success,
    ).toBe(false);
  });

  it('wants the whole list on the edit, never a silent clear', () => {
    expect(relativeEditSchema.safeParse(record()).success).toBe(false);
    expect(relativeEditSchema.safeParse(record([])).success).toBe(true);
  });
});

const existingLink = (relativeId: string, phone: string | null, mainContact: boolean) => ({
  kind: 'existing',
  relativeId,
  phone,
  relationship: 'father',
  mainContact,
  portalAccess: true,
  receivesNotices: true,
});

describe('relatives with no phone (task 11.32; 04, Main phone: optional)', () => {
  const one = '0196c000-0000-7000-8000-000000000001';
  const two = '0196c000-0000-7000-8000-000000000002';

  it('takes two new relatives with no phone, and two found ones with no phone', () => {
    expect(
      studentRelativesInputSchema.safeParse([newLink(null, true), newLink(null, false)]).success,
    ).toBe(true);
    expect(
      studentRelativesInputSchema.safeParse([
        existingLink(one, null, true),
        existingLink(two, null, false),
      ]).success,
    ).toBe(true);
  });

  it('still refuses one person twice, and one phone twice', () => {
    expect(
      studentRelativesInputSchema.safeParse([
        existingLink(one, null, true),
        existingLink(one, null, false),
      ]).success,
    ).toBe(false);
    expect(
      studentRelativesInputSchema.safeParse([
        existingLink(one, '+998901234567', true),
        newLink('+998901234567', false),
      ]).success,
    ).toBe(false);
  });
});

describe('the search of relatives (task 11.32)', () => {
  it('starts at two characters, trimmed', () => {
    expect(relativeFindQuerySchema.safeParse({ q: ' D ' }).success).toBe(false);
    expect(relativeFindQuerySchema.safeParse({ q: 'Di' }).success).toBe(true);
    expect(relativeFindQuerySchema.safeParse({ q: 'Di', branch: 'x' }).success).toBe(false);
  });
});

describe('Change responsible (task 11.32; 04, Change responsible)', () => {
  const id = '0196c000-0000-7000-8000-000000000003';

  it('takes a linked, a found, a new and a new-owner relative', () => {
    for (const to of [
      { kind: 'linked', relativeId: id },
      { kind: 'existing', relativeId: id, phone: null, relationship: 'father' },
      {
        kind: 'new',
        relative: { fullName: 'Bahodir Qodirov', phone: null, workplace: '', email: '' },
        relationship: 'father',
      },
      {
        kind: 'new_owner',
        relative: { fullName: 'Bahodir Qodirov', phone: '+998901234567', workplace: '', email: '' },
        previousId: id,
        previousPhone: null,
        relationship: 'father',
      },
    ]) {
      expect(responsibleTargetSchema.safeParse(to).success, to.kind).toBe(true);
    }
  });

  it('refuses a new owner whose earlier relative keeps the same phone', () => {
    expect(
      responsibleTargetSchema.safeParse({
        kind: 'new_owner',
        relative: { fullName: 'Bahodir Qodirov', phone: '+998901234567', workplace: '', email: '' },
        previousId: id,
        previousPhone: '+998901234567',
        relationship: 'father',
      }).success,
    ).toBe(false);
  });

  it('needs the choice for the previous one and refuses a field it does not know', () => {
    const change = {
      to: { kind: 'linked', relativeId: id },
      previous: 'keep',
      forSiblings: true,
      seen: [],
    };
    expect(responsibleChangeSchema.safeParse(change).success).toBe(true);
    expect(responsibleChangeSchema.safeParse({ ...change, previous: 'drop' }).success).toBe(false);
    expect(responsibleChangeSchema.safeParse({ ...change, branchId: id }).success).toBe(false);
    // A linked relative takes no relationship: it keeps its own.
    expect(
      responsibleChangeSchema.safeParse({
        ...change,
        to: { kind: 'linked', relativeId: id, relationship: 'father' },
      }).success,
    ).toBe(false);
  });
});
