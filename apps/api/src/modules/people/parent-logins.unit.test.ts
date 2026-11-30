import { describe, expect, it } from 'vitest';
import { fitsBase, loginsToRemake, type ParentLoginRow } from './parent-logins.service.js';

const row = (fullName: string, login: string): ParentLoginRow => ({
  account_id: `00000000-0000-7000-8000-${String(login.length).padStart(12, '0')}`,
  relative_id: '00000000-0000-7000-8000-000000000001',
  full_name: fullName,
  login,
  own_password: false,
  chat_linked: false,
});

// Task 11.31 (pull request #419, decision 1): which Parent logins are made again: every login
// that is not what today's rule (`parentLoginBase`, surname first) makes from the full name.
// Every name is invented.
describe('the logins to make again', () => {
  it('takes the base and the base with a number from 2 as made by the rule', () => {
    expect(fitsBase('b.valiyev', 'b.valiyev')).toBe(true);
    expect(fitsBase('b.valiyev2', 'b.valiyev')).toBe(true);
    expect(fitsBase('b.valiyev13', 'b.valiyev')).toBe(true);
    expect(fitsBase('b.valiyev1', 'b.valiyev')).toBe(false);
    expect(fitsBase('b.valiyev02', 'b.valiyev')).toBe(false);
    expect(fitsBase('b.valiyeva', 'b.valiyev')).toBe(false);
    expect(fitsBase('b.ogli', 'b.valiyev')).toBe(false);
  });

  it('lists a login made from a patronymic or the other way round, never a correct one', () => {
    const ogli = row('Valiyev Botir Ali oʻgʻli', 'b.ogli');
    const qizi = row('Karimova Kamola Ali qizi', 'k.qizi');
    const nameFirst = row('Botir Valiyev', 'b.valiyev');
    const correct = row('Valiyev Botir Ali oʻgʻli', 'b.valiyev3');
    const cyrillic = row('Валиев Ботир', 'b.valiev');
    const { listed, cannotMake } = loginsToRemake([ogli, qizi, nameFirst, correct, cyrillic]);
    expect(listed.map((one) => [one.row.login, one.base])).toEqual([
      ['b.ogli', 'b.valiyev'],
      ['k.qizi', 'k.karimova'],
      ['b.valiyev', 'v.botir'],
    ]);
    expect(cannotMake).toBe(0);
  });

  it('counts a name that gives no login, and one whose login is too long, never listing them', () => {
    const { listed, cannotMake } = loginsToRemake([
      row('Valiyev 2', 'v.ogli'),
      row(`${'Q'.repeat(63)} Ali`, 'a.ogli'),
      row(`${'Q'.repeat(62)} Ali`, 'a.qizi'),
    ]);
    expect(listed.map((one) => one.base)).toEqual([`a.${'q'.repeat(62)}`]);
    expect(cannotMake).toBe(2);
  });
});
