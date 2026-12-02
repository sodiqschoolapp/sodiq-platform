import type { TFunction } from 'i18next';

/**
 * A score or a total typed in the journal (task 11.25b; `07`, The total: "up to two digits after
 * the decimal point … A comma typed is read as the point, in every language"; `edge/journal`,
 * "The teacher types "1" then "2" for 12.": "Letters, numbers above the total and more than two
 * digits after the point are refused in the cell; a comma is read as the point ("7,5" is 7.5);
 * "8." is read as 8"). Task 11.38: the comma is read here, before the number is sent, in the
 * grid, the totals and lesson mode alike.
 */

/** Why a typed number is refused in its cell. */
export type AmountRefusalReason = 'decimals' | 'notNumber' | 'range';

/** A refused number with what the cell's message names: the reason and the range. */
export interface NumberRefusal {
  /** `whole`: a rating exam score, whole numbers only (`edge/journal`). */
  readonly reason: AmountRefusalReason | 'whole';
  readonly min: number;
  readonly max: number;
}

/** What was typed: a number, `null` for an emptied cell, or the reason it is refused. */
export type ReadAmount =
  | { readonly kind: 'value'; readonly value: number | null }
  | { readonly kind: 'refused'; readonly reason: AmountRefusalReason };

const AMOUNT = /^(\d+)(?:\.(\d*))?$/;

/** Reads a score (from 0) or a total (from 1) typed with at most two digits after a point. */
export function readWorkAmount(typed: unknown, min: number, max: number): ReadAmount {
  const text =
    typeof typed === 'number' ? String(typed) : typeof typed === 'string' ? typed.trim() : '';
  if (text === '') return { kind: 'value', value: null };
  // A phone set to Uzbek or Russian shows a comma on its decimal keypad (owner, 2 December 2026):
  // one comma is the point; a second separator makes it no number.
  const parts = AMOUNT.exec(text.replace(',', '.'));
  if (parts === null) return { kind: 'refused', reason: 'notNumber' };
  const [, whole = '', decimals = ''] = parts;
  if (decimals.length > 2) return { kind: 'refused', reason: 'decimals' };
  // "8." is 8; the text is a plain decimal of at most two places, which a JS number writes back
  // exactly (`String`), and which the server reads from that text (`packages/calc`).
  const value = Number(decimals === '' ? whole : `${whole}.${decimals}`);
  if (value < min || value > max) return { kind: 'refused', reason: 'range' };
  return { kind: 'value', value };
}

/** The message of a refused number, in the person's language. */
export function refusalText(t: TFunction, refusal: NumberRefusal): string {
  switch (refusal.reason) {
    case 'decimals':
      return t('journal.refusals.decimals');
    case 'notNumber':
      return t('journal.refusals.notNumber');
    case 'whole':
      return t('journal.rating.wholeNumber', { max: refusal.max });
    case 'range':
      return refusal.min === 0
        ? t('journal.works.amount', { total: refusal.max })
        : t('journal.works.totalAmount');
  }
}
