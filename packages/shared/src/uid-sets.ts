import { z } from 'zod';

/**
 * The UID sets (docs/spec/04-people.md, UID sets; task 11.10, pull request #479): one set per
 * grade for the whole school, fixed for good, with the last number the system gave. The Super
 * Admin reads the table (`uid_sets` `view`): "each grade's set, the last number given and the
 * numbers left"; a set with fewer than 50 numbers left is marked, and a full one gives no UID.
 */

/** Below this many numbers left a set is marked and the Super Admins are told once (`04`). */
export const UID_SET_LOW = 50;

/** The highest number of a set: "a number from 001 to 999" (`04`). */
export const UID_SET_LAST = 999;

/** A set as written in `04`: `2601XXX`, `26-XXX`. */
export const uidSetWritten = (prefix: string, separator: string): string =>
  `${prefix}${separator}XXX`;

export const uidSetSchema = z.object({
  grade: z.int().min(0).max(11),
  /** As written in `04`: `2601XXX`, `26-XXX`. */
  set: z.string(),
  /** The last number given, as a UID (`2601131`, `26-070`); `null` before the first. */
  lastGiven: z.string().nullable(),
  /** The numbers after the last one that no student holds. */
  left: z.int().min(0).max(UID_SET_LAST),
  /** Fewer than 50 left. */
  low: z.boolean(),
  /** None left: the set gives no UID. */
  full: z.boolean(),
  /** When the Super Admins were told it fell under 50; `null` when not yet. */
  toldAt: z.iso.datetime({ offset: true }).nullable(),
});

export type UidSet = z.infer<typeof uidSetSchema>;

export const uidSetListSchema = z.object({ sets: z.array(uidSetSchema) });

export type UidSetList = z.infer<typeof uidSetListSchema>;
