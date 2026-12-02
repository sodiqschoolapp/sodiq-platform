import { describe, expect, it } from 'vitest';
import { bellScheduleRecordSchema, bellScheduleSaveSchema, bellSoatsOf } from './bell-schedules.js';

// Task 11.41: the bell schedule as typed.
describe('the bell schedule as typed', () => {
  it('reads one soat a line, with a hyphen or a dash', () => {
    expect(bellSoatsOf('09:00-09:40\n\n 09:50 – 10:30 ')).toEqual([
      { start: '09:00', end: '09:40' },
      { start: '09:50', end: '10:30' },
    ]);
    expect(bellSoatsOf('09:00')).toBeNull();
    expect(bellSoatsOf('9:00-9:40')).toBeNull();
  });

  it('refuses soats that overlap or run backwards, on the field of the soats', () => {
    const refused = bellScheduleRecordSchema.safeParse({
      from: '2026-10-12',
      soats: '09:00-09:40\n09:30-10:10',
    });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues.map((issue) => issue.path)).toEqual([['soats']]);
    expect(
      bellScheduleSaveSchema.safeParse({
        from: '2026-10-12',
        soats: [{ start: '09:40', end: '09:00' }],
      }).success,
    ).toBe(false);
    expect(
      bellScheduleRecordSchema.safeParse({ from: '2026-10-12', soats: '09:00-09:40\n09:40-10:20' })
        .success,
    ).toBe(true);
  });
});
