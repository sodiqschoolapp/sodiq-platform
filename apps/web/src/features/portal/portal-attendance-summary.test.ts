import {
  attendanceSummaryKind,
  attendanceSummaryLine,
  DIGEST_TEXTS,
  LANGUAGES,
  type PortalAttendanceSummary,
} from '@sodiq/shared';
import { describe, expect, it } from 'vitest';
import { createI18n } from '@/i18n/i18n';
import { attendanceSummaryText } from './portal-attendance-summary';

/**
 * Task 11.46, item 5: the summary line of the parent's Attendance page is the digest's sentence
 * (`10`, the digest's attendance line), in each language, for every sentence the digest can write.
 * Counts from 1 to 25 reach every plural form of the three languages (Russian 1, 2–4, 5–20, 21).
 */
function every(): PortalAttendanceSummary[] {
  const found: PortalAttendanceSummary[] = [];
  for (let lessons = 1; lessons <= 25; lessons++) {
    // Nothing entered yet.
    found.push({ marked: 0, attended: 0, late: 0, unmarked: lessons });
    // All on time; all with some late; some attended; none attended.
    found.push({ marked: lessons, attended: lessons, late: 0, unmarked: 0 });
    for (const late of [1, lessons]) {
      found.push({ marked: lessons, attended: lessons, late, unmarked: 0 });
    }
    for (let attended = 0; attended < lessons; attended++) {
      found.push({ marked: lessons, attended, late: 0, unmarked: 1 });
    }
  }
  return found;
}

describe('the summary line of the Attendance page (task 11.46)', () => {
  it.each(LANGUAGES)('writes what the digest writes, in %s', (language) => {
    const t = createI18n(language).t;
    const kinds = new Set<string>();
    for (const summary of every()) {
      kinds.add(attendanceSummaryKind(summary));
      expect(attendanceSummaryText(t, summary), JSON.stringify(summary)).toBe(
        attendanceSummaryLine(DIGEST_TEXTS[language], summary),
      );
    }
    expect([...kinds].sort()).toEqual(['all_late', 'all_on_time', 'not_entered', 'some']);
  });

  it('shows no line for a week without a held platform lesson', () => {
    const t = createI18n('en').t;
    expect(attendanceSummaryText(t, { marked: 0, attended: 0, late: 0, unmarked: 0 })).toBeNull();
  });
});
