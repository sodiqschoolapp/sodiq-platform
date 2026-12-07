import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { uz } from '@/i18n/locales/uz';
import { shownName } from './shown-name';

describe('the name of a control that shows a shorter word', () => {
  it('is the full words where they hold the shown word, in any case', () => {
    expect(shownName('Qurilma boʻyicha', 'Qurilma')).toBe('Qurilma boʻyicha');
    expect(shownName('Write the reason', 'Reason')).toBe('Write the reason');
  });

  it('leads with the shown word where the full words do not hold it', () => {
    expect(shownName('Как на устройстве', 'Система')).toBe('Система (Как на устройстве)');
  });

  it('holds the shown word for every short word of the three languages', () => {
    for (const texts of [uz, ru, en]) {
      for (const option of ['device', 'light', 'dark'] as const) {
        const short = texts.theme.short[option];
        expect(shownName(texts.theme[option], short).toLocaleLowerCase()).toContain(
          short.toLocaleLowerCase(),
        );
      }
      const action = texts.journal.classAttendance.reasons.action;
      expect(shownName(texts.home.missingReasons.write, action).toLocaleLowerCase()).toContain(
        action.toLocaleLowerCase(),
      );
    }
  });
});
