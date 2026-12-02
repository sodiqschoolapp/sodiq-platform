import { describe, expect, it } from 'vitest';
import { readWorkAmount } from './work-amount';

// Task 11.38: `07`, The total ("A comma typed is read as the point, in every language");
// `edge/journal`, "The teacher types "1" then "2" for 12." ("a comma is read as the point ("7,5" is
// 7.5); "8." is read as 8"); `14`, Rule tests (a comma read as the point).
describe('a number typed in the journal', () => {
  it('reads a comma as the point', () => {
    expect(readWorkAmount('7,5', 0, 10)).toEqual({ kind: 'value', value: 7.5 });
    expect(readWorkAmount('8,25', 0, 10)).toEqual({ kind: 'value', value: 8.25 });
    expect(readWorkAmount('8,', 0, 10)).toEqual({ kind: 'value', value: 8 });
    expect(readWorkAmount(' 12,5 ', 1, 1000)).toEqual({ kind: 'value', value: 12.5 });
  });

  it('reads the point as before', () => {
    expect(readWorkAmount('7.5', 0, 10)).toEqual({ kind: 'value', value: 7.5 });
    expect(readWorkAmount('8.', 0, 10)).toEqual({ kind: 'value', value: 8 });
    expect(readWorkAmount('', 0, 10)).toEqual({ kind: 'value', value: null });
  });

  it('refuses two separators, letters, three decimals and a number out of range', () => {
    expect(readWorkAmount('7,5,1', 0, 10)).toEqual({ kind: 'refused', reason: 'notNumber' });
    expect(readWorkAmount('7.5,1', 0, 10)).toEqual({ kind: 'refused', reason: 'notNumber' });
    expect(readWorkAmount(',5', 0, 10)).toEqual({ kind: 'refused', reason: 'notNumber' });
    expect(readWorkAmount('abc', 0, 10)).toEqual({ kind: 'refused', reason: 'notNumber' });
    expect(readWorkAmount('7,555', 0, 10)).toEqual({ kind: 'refused', reason: 'decimals' });
    expect(readWorkAmount('10,01', 0, 10)).toEqual({ kind: 'refused', reason: 'range' });
    expect(readWorkAmount('0,5', 1, 1000)).toEqual({ kind: 'refused', reason: 'range' });
  });
});
