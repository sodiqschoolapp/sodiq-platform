/**
 * Short subject names for the whole school's week (task 11.42, decision 5; `06`, On a computer:
 * "each cell a short subject name on the subject's light colour … with a legend of the short
 * names"). The spec stores no short name, so the page makes them from the names in the language
 * shown: the first word's first three letters, four where three are shared; where four letters of
 * the first word are still shared, the last letter gives way to the first letter of the next word
 * or, without one, to a digit. Letters are graphemes, so oʻ and gʻ (U+02BB) are one letter.
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The letters of a word as graphemes, the modifier letters of oʻ and gʻ kept with their letter. */
function lettersOf(word: string): string[] {
  const letters: string[] = [];
  for (const { segment } of segmenter.segment(word)) {
    const last = letters.length - 1;
    // U+02BB and U+02BC are letters of their own to Intl; in Uzbek they belong to the o or g before.
    if ((segment === 'ʻ' || segment === 'ʼ') && last >= 0) {
      letters[last] = `${letters[last] ?? ''}${segment}`;
    } else {
      letters.push(segment);
    }
  }
  return letters;
}

const wordsOf = (name: string): string[][] =>
  name
    .split(/[\s\-–—(),.]+/u)
    .filter((one) => one !== '')
    .map(lettersOf);

const capital = (letters: readonly string[]): string => {
  const [first = '', ...rest] = letters;
  return `${first.toLocaleUpperCase()}${rest.join('')}`;
};

/** The short name of each subject, by id, unique among the subjects given. */
export function shortNames(
  subjects: readonly { id: string; name: string }[],
): ReadonlyMap<string, string> {
  const sorted = [...new Map(subjects.map((one) => [one.id, one])).values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const words = new Map(sorted.map((one) => [one.id, wordsOf(one.name)]));
  const first = (id: string, length: number) =>
    capital((words.get(id)?.[0] ?? []).slice(0, length));
  const result = new Map<string, string>();
  const taken = new Set<string>();
  const groups = new Map<string, string[]>();
  for (const one of sorted) {
    const key = first(one.id, 3).toLocaleLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), one.id]);
  }
  for (const ids of groups.values()) {
    if (ids.length === 1) {
      const [id = ''] = ids;
      result.set(id, first(id, 3));
      continue;
    }
    // Shared three letters: four letters each, then the fallback where four are shared too.
    const fours = new Map<string, string[]>();
    for (const id of ids) {
      const key = first(id, 4).toLocaleLowerCase();
      fours.set(key, [...(fours.get(key) ?? []), id]);
    }
    for (const same of fours.values()) {
      if (same.length === 1) {
        const [id = ''] = same;
        result.set(id, first(id, 4));
        continue;
      }
      let digit = 2;
      for (const [index, id] of same.entries()) {
        const base = first(id, 3);
        if (index === 0) {
          result.set(id, base);
          continue;
        }
        const next = words.get(id)?.[1]?.[0];
        const lettered = next === undefined ? null : `${base}${next.toLocaleUpperCase()}`;
        if (lettered !== null && !taken.has(lettered.toLocaleLowerCase())) {
          result.set(id, lettered);
        } else {
          while (taken.has(`${base}${String(digit)}`.toLocaleLowerCase())) digit += 1;
          result.set(id, `${base}${String(digit)}`);
          digit += 1;
        }
        taken.add((result.get(id) ?? '').toLocaleLowerCase());
      }
    }
    for (const id of ids) taken.add((result.get(id) ?? '').toLocaleLowerCase());
  }
  // A short name can still meet another group's four letters ("Mat2" never does, "MatC" may):
  // any clash left is given a digit, so every name is unique.
  const seen = new Set<string>();
  for (const one of sorted) {
    let name = result.get(one.id) ?? '';
    if (seen.has(name.toLocaleLowerCase())) {
      const base = lettersOf(name).slice(0, 3).join('');
      let digit = 2;
      while (seen.has(`${base}${String(digit)}`.toLocaleLowerCase())) digit += 1;
      name = `${base}${String(digit)}`;
      result.set(one.id, name);
    }
    seen.add(name.toLocaleLowerCase());
  }
  return result;
}
