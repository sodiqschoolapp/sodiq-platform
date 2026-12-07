import { describe, expect, it } from 'vitest';
import { shortNames } from './short-names';

const person = (id: string, lastName: string, firstName: string) => ({ id, lastName, firstName });

// The owner, 7 December 2026: "just show the name only with one letter of surname like A. Madina".
describe('the short names of students', () => {
  it('is the first letter of the surname and the first name', () => {
    const names = shortNames([
      person('a', 'Abdullayeva', 'Madina'),
      person('b', 'Toshpoʻlatov', 'Sardorbek'),
    ]);
    expect(names.get('a')).toBe('A. Madina');
    expect(names.get('b')).toBe('T. Sardorbek');
  });

  it('counts oʻ, gʻ, sh and ch as one letter', () => {
    const names = shortNames([
      person('a', 'Oʻrinova', 'Laylo'),
      person('b', 'Gʻulomov', 'Aziz'),
      person('c', 'Sharipova', 'Dilnoza'),
      person('d', 'Choriyev', 'Bekzod'),
    ]);
    expect([...names.values()]).toEqual(['Oʻ. Laylo', 'Gʻ. Aziz', 'Sh. Dilnoza', 'Ch. Bekzod']);
  });

  it('tells two students who would read the same apart by more letters of the surname', () => {
    const names = shortNames([
      person('a', 'Abdullayeva', 'Madina'),
      person('b', 'Alimova', 'Madina'),
      person('c', 'Azimova', 'Nilufar'),
    ]);
    expect(names.get('a')).toBe('Ab. Madina');
    expect(names.get('b')).toBe('Al. Madina');
    // A student who reads apart keeps one letter.
    expect(names.get('c')).toBe('A. Nilufar');
  });

  it('keeps the whole names where three letters of the surname do not tell them apart', () => {
    const names = shortNames([
      person('a', 'Talaba1', 'Olim'),
      person('b', 'Talaba10', 'Olim'),
      person('c', 'Tursunov', 'Olim'),
    ]);
    expect(names.get('a')).toBe('Talaba1 Olim');
    expect(names.get('b')).toBe('Talaba10 Olim');
    expect(names.get('c')).toBe('Tu. Olim');
  });

  it('keeps the whole name of students whose names are the same', () => {
    const names = shortNames([
      person('a', 'Karimov', 'Javohir'),
      person('b', 'Karimov', 'Javohir'),
    ]);
    expect(names.get('a')).toBe('Karimov Javohir');
    expect(names.get('b')).toBe('Karimov Javohir');
  });

  it('joins the ʻ only to o and g', () => {
    const names = shortNames([
      person('a', 'Aʼzamov', 'Madina'),
      person('b', "A'zamova", 'Laylo'),
      person('c', "O'rinov", 'Aziz'),
    ]);
    expect(names.get('a')).toBe('A. Madina');
    expect(names.get('b')).toBe('A. Laylo');
    expect(names.get('c')).toBe("O'. Aziz");
  });

  it('counts a student named on several rows once', () => {
    const madina = person('a', 'Abdullayeva', 'Madina');
    const names = shortNames([madina, person('b', 'Karimov', 'Javohir'), madina, madina]);
    expect(names.get('a')).toBe('A. Madina');
    expect(names.get('b')).toBe('K. Javohir');
  });

  it('shows the first name alone where the surname is empty', () => {
    expect(shortNames([person('a', '', 'Madina')]).get('a')).toBe('Madina');
  });
});
