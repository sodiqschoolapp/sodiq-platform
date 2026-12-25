import { studentQuarterOutcome, type StudentQuarterInput } from '@sodiq/calc';
import { describe, expect, it } from 'vitest';
import { fixedResultOf } from './journal-grid.service.js';

// Task 11.29, the review of the code, round 1, finding 1 (`07`, Exemptions; proposal 3.5): a
// quarter "not placed, no lessons" shows no number in the journal grid, also when a rating
// entry would give one, as the results table and the closing checklist say. The case is
// calc's own: a rating entry, no lesson, a day in no group no exemption covered.
describe('the result the quarter outcome fixes in the journal grid', () => {
  const input: StudentQuarterInput = {
    weights: { attendance: 20, classwork: 40, homework: 20, ratingExam: 20 },
    attendanceValues: { lateValue: 50, skippedValue: 0 },
    lessons: [],
    ratingExam: { kind: 'score', score: 90, total: 100 },
    quarterClosed: false,
    heldInJournals: 0,
    countsFrom: null,
    leftSubjectOn: null,
    atLeaving: null,
    decision: null,
    noGroup: [{ from: '2026-11-03', until: '2026-12-29', coveredByFullExemption: false }],
  };

  it('shows "not placed" for a rating entry with no lessons and an uncovered day in no group', () => {
    const outcome = studentQuarterOutcome(input);
    expect(outcome.kind).toBe('not_placed');
    expect(fixedResultOf(outcome)).toBe('not_placed');
  });

  it('shows "Exempt" when every day in no group was covered, and the number otherwise', () => {
    const covered = studentQuarterOutcome({
      ...input,
      noGroup: [{ from: '2026-11-03', until: '2026-12-29', coveredByFullExemption: true }],
    });
    expect(fixedResultOf(covered)).toBe('exempt');
    expect(fixedResultOf(null)).toBeNull();
    expect(fixedResultOf({ kind: 'number' })).toBeNull();
    expect(fixedResultOf({ kind: 'not_assessed' })).toBe('not_assessed');
  });
});
