import { describe, expect, it } from 'vitest';
import { LoginNameError } from '../auth/login.js';
import { parentLoginBase } from './parent-accounts.service.js';

// Owner, 29 November 2026: a relative's full name is written surname first, as the relative form
// asks ("Surname, name, patronymic") and documents write it. The login is the first letter of the
// name, a dot and the surname; the father's name and "oʻgʻli" or "qizi" are not read. All names
// are invented.
describe('the login of a Parent account', () => {
  it('reads the surname and the name, not the father’s name or “oʻgʻli”', () => {
    expect(parentLoginBase('Valiyev Botir Ali oʻgʻli')).toBe('b.valiyev');
    // Before the change the last word was read: `b.ogli`, the same for every such father.
    expect(parentLoginBase('Valiyev Botir Ali oʻgʻli')).not.toBe('b.ogli');
  });

  it('reads a mother’s “qizi” the same way', () => {
    expect(parentLoginBase('Valiyeva Dilnoza Botir qizi')).toBe('d.valiyeva');
  });

  it('takes a name of two words as surname and name', () => {
    expect(parentLoginBase('Valiyev Botir')).toBe('b.valiyev');
    expect(parentLoginBase('  Valiyev   Botir  ')).toBe('b.valiyev');
  });

  it('drops the apostrophes of Uzbek Latin, as a staff login does', () => {
    expect(parentLoginBase('Oʻtkirov Gʻulom Ali oʻgʻli')).toBe('g.otkirov');
  });

  it('reads a Cyrillic full name in Latin letters', () => {
    expect(parentLoginBase('Каримов Шерзод')).toMatch(/^s\.karimov$/);
  });

  it('gives a one-word name its first letter and itself', () => {
    expect(parentLoginBase('Valiyev')).toBe('v.valiyev');
  });

  it('refuses a name that gives no login, as before', () => {
    expect(() => parentLoginBase('2 3')).toThrow(LoginNameError);
  });
});
