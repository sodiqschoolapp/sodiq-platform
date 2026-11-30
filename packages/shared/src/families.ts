import { z } from 'zod';

/**
 * Brothers and sisters under one responsible relative (task 11.33;
 * edge/close-relatives, "Brothers and sisters have different responsible
 * relatives"). A family is the connected group of active students linked
 * through shared relatives, worked out on every read, never stored (plan of
 * #421, decision 2). The Super Admin confirms every family at once; the
 * Academic Vice Principal one family of the branch at a time (decision 4).
 */

/** The families of one confirm, at most. */
export const FAMILIES_CONFIRM_MAX = 500;
/** The children of one family, at most, in a confirm. */
export const FAMILY_STUDENTS_MAX = 50;

/** A child of a family the reader may read: named, with the class and branch. */
export const familyStudentSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  grade: z.number().int().nullable(),
  className: z.string().nullable(),
  branchName: z.string(),
  /** The relative who is this child's main contact now. */
  mainRelativeId: z.uuid(),
});

export type FamilyStudent = z.infer<typeof familyStudentSchema>;

/** Children of a branch the reader may not read: counted with their branch only (decision 3). */
export const familyCountedSchema = z.object({
  branchName: z.string(),
  count: z.number().int().positive(),
});

export type FamilyCounted = z.infer<typeof familyCountedSchema>;

/** A relative linked to children of the family. */
export const familyRelativeSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  /** The family's children of whom this relative is the main contact now. */
  responsibleFor: z.number().int().nonnegative(),
  /** The Parent account has a password of its own (decision 10). */
  ownPassword: z.boolean(),
  /** Linked to every child of the family. */
  common: z.boolean(),
});

export type FamilyRelative = z.infer<typeof familyRelativeSchema>;

export const splitFamilySchema = z.object({
  /** The children the reader may read, sorted by branch, class and name. */
  students: z.array(familyStudentSchema),
  /** Children of other branches, counted (the Academic Vice Principal's read). */
  elsewhere: z.array(familyCountedSchema),
  /** The relatives linked to the children the reader may read, common ones first. */
  relatives: z.array(familyRelativeSchema),
  /** The proposed responsible relative, by the order of edge/close-relatives; null when none is common. */
  proposedRelativeId: z.uuid().nullable(),
  /** A child studies in another branch than the branch of the request. */
  acrossBranches: z.boolean(),
  /** The reader may confirm this family (the server decides: a family across branches is the Super Admin's). */
  canConfirm: z.boolean(),
});

export type SplitFamily = z.infer<typeof splitFamilySchema>;

export const splitFamiliesSchema = z.object({
  /** Families with a relative common to every child. */
  families: z.array(splitFamilySchema),
  /** Families with no relative common to every child: listed apart, never changed. */
  apart: z.array(splitFamilySchema),
  /** The reader confirms every family at once (the Super Admin); otherwise one at a time. */
  allAtOnce: z.boolean(),
});

export type SplitFamilies = z.infer<typeof splitFamiliesSchema>;

/** One family of a confirm: its children as read, and the relative chosen. */
export const familyChoiceSchema = z.strictObject({
  studentIds: z.array(z.uuid()).min(1).max(FAMILY_STUDENTS_MAX),
  relativeId: z.uuid(),
});

export type FamilyChoice = z.infer<typeof familyChoiceSchema>;

export const familiesConfirmSchema = z
  .strictObject({
    families: z.array(familyChoiceSchema).min(1).max(FAMILIES_CONFIRM_MAX),
  })
  // A child is in one family: a body naming a child twice would move its mark twice and leave
  // the family split (spec review of the code of #421, finding 2).
  .refine(
    (confirm) => {
      const ids = confirm.families.flatMap((family) => family.studentIds);
      return new Set(ids).size === ids.length;
    },
    { message: 'A child is named in one family only.', path: ['families'] },
  );

export type FamiliesConfirm = z.infer<typeof familiesConfirmSchema>;
