import { describe, expect, it } from 'vitest';
import { patternFactsDataSchema } from './timetable.js';

// Task 11.58 (.claude/rules/timetable.md): the grid runs the rule engine in the
// browser from the parsed pattern data, so `notPlaced` must survive the parse.
describe('patternFactsDataSchema', () => {
  it('keeps the students not placed of each subject', () => {
    const subjectId = '019a0000-0000-7000-8000-000000001158';
    const studentId = '019a0000-0000-7000-8000-000000002158';
    const shape = patternFactsDataSchema.shape.notPlaced;
    expect(shape.parse([{ subjectId, studentIds: [studentId] }])).toEqual([
      { subjectId, studentIds: [studentId] },
    ]);
    expect(shape.parse(undefined)).toBeUndefined();
  });
});
