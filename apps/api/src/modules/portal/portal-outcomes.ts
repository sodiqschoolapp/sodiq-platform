import type { PortalOutcome, PortalYear, QuarterOutcomeShown, StudentResults } from '@sodiq/shared';

type YearShown = NonNullable<StudentResults['subjects'][number]['year']>;

/**
 * A quarter outcome of the staff results as the portal sends it (`10`, What parents see: the
 * staff page's own outcome). Every kind is answered here, so a kind added to the staff results
 * fails the type-check until the portal answers it too: a kind passed through unread failed the
 * portal's answer for every child with it (Sentry SODIQ-PRODUCTION-6, December 2026).
 */
export function portalOutcomeOf(outcome: QuarterOutcomeShown): PortalOutcome {
  switch (outcome.kind) {
    case 'number':
      return {
        kind: 'number',
        shown: outcome.shown,
        grade: outcome.grade,
        provisional: outcome.provisional,
        leftOut: [...outcome.leftOut],
        flags: [...outcome.flags],
      };
    case 'exempt':
    case 'not_assessed':
    case 'no_result':
      return { kind: outcome.kind };
    case 'not_placed':
      // `undecided` is a step of closing for the Academic Vice Principal, not for families.
      return { kind: 'not_placed' };
    default:
      return unanswered(outcome);
  }
}

/** The year result of the staff results as the portal sends it; every kind answered. */
export function portalYearOf(year: YearShown): PortalYear {
  switch (year.kind) {
    case 'number':
      return { kind: 'number', shown: year.shown, grade: year.grade, basedOn: year.basedOn };
    case 'no_result':
      return { kind: 'no_result' };
    case 'decision_missing':
      // Which quarters wait for a decision is a step of closing, not for families.
      return { kind: 'decision_missing' };
    default:
      return unanswered(year);
  }
}

function unanswered(value: never): never {
  throw new Error(`A result kind the portal does not answer: ${JSON.stringify(value)}`);
}
