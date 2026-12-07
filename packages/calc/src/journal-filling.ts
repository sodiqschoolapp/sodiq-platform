/**
 * The share of lessons filled of the journal discipline report (task 11.57;
 * docs/spec/08-results-rating-analytics.md, Journal discipline):
 *
 * - "A teacher's share of lessons filled is the lessons complete (`07`, Lesson status) out of the
 *   lessons held that count for the teacher … worked out by the calculation module and rounded
 *   once to a whole percent." The same ratio sums a branch or a day: more lessons, never a mean of
 *   percents.
 * - "Bands. 90% and over, 70% to 89%, under 70%." A band is read from the percent shown, so a
 *   teacher shown at 90% is never drawn in the middle band.
 */
import { Fraction } from './fraction.js';
import { CalcInputError, wholeNumberIn } from './input.js';

export type FillingBand = 'high' | 'middle' | 'low';

export interface JournalFilling {
  readonly complete: number;
  readonly held: number;
  /** `complete / held` as a percent, exact; `null` when nothing was held. */
  readonly share: Fraction | null;
  /** The share rounded once, half up, to a whole percent. */
  readonly percent: number | null;
  readonly band: FillingBand | null;
}

/** The lowest percent of the top band and of the middle band. */
export const FILLING_BANDS = { high: 90, middle: 70 } as const;

const MAX_LESSONS = 1_000_000n;

export function journalFilling(complete: number, held: number): JournalFilling {
  const lessonsHeld = wholeNumberIn(held, 'held', 0n, MAX_LESSONS);
  const lessonsComplete = wholeNumberIn(complete, 'complete', 0n, MAX_LESSONS);
  if (lessonsComplete > lessonsHeld) {
    throw new CalcInputError(
      'out_of_range',
      `complete (${lessonsComplete}) must not be more than held (${lessonsHeld}).`,
    );
  }
  if (lessonsHeld === 0n) return { complete, held, share: null, percent: null, band: null };
  const share = Fraction.of(lessonsComplete * 100n, lessonsHeld);
  const rounded = share.roundHalfUp();
  const band: FillingBand =
    rounded >= BigInt(FILLING_BANDS.high)
      ? 'high'
      : rounded >= BigInt(FILLING_BANDS.middle)
        ? 'middle'
        : 'low';
  return { complete, held, share, percent: Number(rounded), band };
}
