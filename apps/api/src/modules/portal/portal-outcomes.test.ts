import {
  portalOutcomeSchema,
  portalYearSchema,
  quarterOutcomeShownSchema,
  type QuarterOutcomeShown,
} from '@sodiq/shared';
import { describe, expect, it } from 'vitest';
import { portalOutcomeOf, portalYearOf } from './portal-outcomes.js';

// The portal answers every kind of the staff results (Sentry SODIQ-PRODUCTION-6: a kind passed
// through unread made the portal's answer fail).
describe('the staff results as the portal sends them', () => {
  const outcomes: QuarterOutcomeShown[] = [
    {
      kind: 'number',
      shown: 74,
      grade: 4,
      provisional: true,
      leftOut: ['homework'],
      flags: ['not_placed', 'few_lessons'],
    },
    { kind: 'exempt' },
    { kind: 'not_assessed' },
    { kind: 'no_result' },
    { kind: 'not_placed', undecided: true },
    { kind: 'not_placed', undecided: false },
  ];

  it('covers every kind of quarter outcome the staff results have', () => {
    const kinds = new Set(outcomes.map((one) => one.kind));
    expect([...kinds].sort()).toEqual(
      [...quarterOutcomeShownSchema.options.map((one) => one.shape.kind.value)].sort(),
    );
  });

  it.each(outcomes)('answers the outcome $kind in the portal’s own form', (outcome) => {
    const sent = portalOutcomeOf(outcome);
    expect(portalOutcomeSchema.parse(sent)).toEqual(sent);
    expect(sent.kind).toBe(outcome.kind);
  });

  it('keeps a number with its grade, flags and parts left out', () => {
    expect(portalOutcomeOf(outcomes[0] as QuarterOutcomeShown)).toEqual({
      kind: 'number',
      shown: 74,
      grade: 4,
      provisional: true,
      leftOut: ['homework'],
      flags: ['not_placed', 'few_lessons'],
    });
  });

  it('sends "not placed, no lessons" without the closing step, decided or not', () => {
    expect(portalOutcomeOf({ kind: 'not_placed', undecided: true })).toEqual({
      kind: 'not_placed',
    });
    expect(portalOutcomeOf({ kind: 'not_placed', undecided: false })).toEqual({
      kind: 'not_placed',
    });
  });

  it('answers every kind of year result, a missing decision without its quarters', () => {
    const years: Parameters<typeof portalYearOf>[0][] = [
      { kind: 'number', shown: 81, grade: 5, basedOn: 3 },
      { kind: 'no_result' },
      { kind: 'decision_missing', quarters: [1, 2] },
    ];
    const sent = years.map((one) => portalYearOf(one));
    expect(sent).toEqual([
      { kind: 'number', shown: 81, grade: 5, basedOn: 3 },
      { kind: 'no_result' },
      { kind: 'decision_missing' },
    ]);
    for (const one of sent) expect(portalYearSchema.parse(one)).toEqual(one);
  });
});
