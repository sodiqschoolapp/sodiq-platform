import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Fraction } from './fraction.js';
import { CalcInputError } from './input.js';
import { journalFilling } from './journal-filling.js';

// docs/spec/08-results-rating-analytics.md, Journal discipline: "Filled" and "Bands".
describe('journalFilling: the share of lessons filled (08, Journal discipline)', () => {
  it('is the lessons complete out of the lessons held, exact', () => {
    const figure = journalFilling(7, 22);
    expect(figure.share?.equals(Fraction.of(700n, 22n))).toBe(true);
    expect(figure.percent).toBe(32n);
    expect(figure.band).toBe('low');
  });

  it('rounds once, half up, and decides the band from the percent shown', () => {
    // 89.5% is shown as 90% and is in the top band.
    expect(journalFilling(179, 200)).toMatchObject({ percent: 90n, band: 'high' });
    // 89.4% is shown as 89%.
    expect(journalFilling(447, 500)).toMatchObject({ percent: 89n, band: 'middle' });
    // 69.5% is shown as 70% and is in the middle band; 69.4% is under 70.
    expect(journalFilling(139, 200)).toMatchObject({ percent: 70n, band: 'middle' });
    expect(journalFilling(347, 500)).toMatchObject({ percent: 69n, band: 'low' });
  });

  it('puts 100% and 0% in their bands', () => {
    expect(journalFilling(5, 5)).toMatchObject({ percent: 100n, band: 'high' });
    expect(journalFilling(0, 4)).toMatchObject({ percent: 0n, band: 'low' });
  });

  it('has no share when nothing was held', () => {
    expect(journalFilling(0, 0)).toEqual({
      complete: 0,
      held: 0,
      share: null,
      percent: null,
      band: null,
    });
  });

  it('refuses more lessons complete than held, and counts that are not whole', () => {
    expect(() => journalFilling(3, 2)).toThrow(CalcInputError);
    expect(() => journalFilling(-1, 2)).toThrow(CalcInputError);
    expect(() => journalFilling(1.5, 2)).toThrow(CalcInputError);
  });

  it('keeps the share between 0 and 100 and the band in step with the percent', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), fc.nat(), (held, seed) => {
        const complete = seed % (held + 1);
        const figure = journalFilling(complete, held);
        expect(figure.share?.equals(Fraction.of(BigInt(complete) * 100n, BigInt(held)))).toBe(true);
        const percent = figure.percent ?? -1n;
        expect(percent).toBeGreaterThanOrEqual(0n);
        expect(percent).toBeLessThanOrEqual(100n);
        expect(figure.band).toBe(percent >= 90n ? 'high' : percent >= 70n ? 'middle' : 'low');
      }),
    );
  });
});
