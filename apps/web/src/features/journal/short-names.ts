/**
 * The short names of students at phone width (the owner, 7 December 2026, the design "Mobile
 * fixes", frames "Absences C" and "Class attendance D": "just show the name only with one letter
 * of surname like A. Madina"). The first letter of the surname, a dot and the first name; oʻ, gʻ,
 * sh and ch count as one letter, as the Uzbek alphabet has them ("Sh. Dilnoza"). The tutuq belgisi
 * after another letter ("Aʼzamov") is a sign of its own, not part of the letter ("A. Madina").
 * A student named on several rows of the list (two days of the home's absences) is one student.
 *
 * Two students of one list who would read the same are told apart by more letters of the surname
 * ("Ab. Madina", "Al. Madina"), up to three letters; past that ("Talaba1" and "Talaba10" would read
 * as other people) they keep the whole name, as do students whose whole names are the same.
 */

/** The most letters of a surname a short name shows. */
const MOST_LETTERS = 3;

interface Named {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
}

const DIGRAPHS = ['sh', 'ch'];
/** The letters an ʻ (or a mark typed for it) joins: oʻ and gʻ. */
const TAKES_OKINA = ['o', 'g'];
const OKINA = /^[ʻʼ'`‘’]$/u;

/** The surname's letters, a digraph or a letter with its ʻ counted as one. */
function lettersOf(surname: string): string[] {
  const letters: string[] = [];
  const chars = [...surname.trim()];
  let index = 0;
  while (index < chars.length) {
    const char = chars[index] ?? '';
    const next = chars[index + 1] ?? '';
    if (TAKES_OKINA.includes(char.toLowerCase()) && OKINA.test(next)) {
      letters.push(char + next);
      index += 2;
    } else if (DIGRAPHS.includes((char + next).toLowerCase())) {
      letters.push(char + next);
      index += 2;
    } else {
      letters.push(char);
      index += 1;
    }
  }
  return letters;
}

const shortOf = (person: Named, count: number): string => {
  const letters = lettersOf(person.lastName);
  if (letters.length === 0) return person.firstName;
  return `${letters.slice(0, count).join('')}. ${person.firstName}`;
};

/** The short name of each student of the list, by id, unique within the list where it can be. */
export function shortNames(rows: readonly Named[]): Map<string, string> {
  const people = [...new Map(rows.map((person) => [person.id, person])).values()];
  const counts = new Map(people.map((person) => [person.id, 1]));
  const names = new Map<string, string>();
  for (;;) {
    names.clear();
    const byName = new Map<string, Named[]>();
    for (const person of people) {
      const name = shortOf(person, counts.get(person.id) ?? 1);
      names.set(person.id, name);
      byName.set(name, [...(byName.get(name) ?? []), person]);
    }
    let grown = false;
    for (const same of byName.values()) {
      if (same.length < 2) continue;
      for (const person of same) {
        const count = counts.get(person.id) ?? 1;
        if (count < Math.min(MOST_LETTERS, lettersOf(person.lastName).length)) {
          counts.set(person.id, count + 1);
          grown = true;
        }
      }
    }
    if (!grown) break;
  }
  // Names still the same with every letter it may use: the whole name.
  const seen = new Map<string, number>();
  for (const name of names.values()) seen.set(name, (seen.get(name) ?? 0) + 1);
  for (const person of people) {
    const name = names.get(person.id) ?? '';
    if ((seen.get(name) ?? 0) > 1) names.set(person.id, `${person.lastName} ${person.firstName}`);
  }
  return names;
}
