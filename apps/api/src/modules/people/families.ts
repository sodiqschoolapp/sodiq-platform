/**
 * Brothers and sisters with different responsible relatives (task 11.33;
 * `edge/close-relatives`: "Brothers and sisters are students who share a
 * linked relative ... The Super Admin sees every family whose main contacts
 * differ and a proposed responsible relative for each: a relative linked to
 * every child; among those, the one already responsible for most of the
 * children; then the one whose account has a password of its own; then the
 * one whose chat was linked first; then the record created first"). Pure: no
 * database, no clock. A family is the connected group of students linked
 * through shared relatives (plan of #421, decision 2), joined by
 * `family_links` (0200) and worked out on every read, never stored.
 */

/** One live link as `family_links` of 0200 answers it. */
export interface FamilyLinkRow {
  /** The family and the child, numbered in this answer only (no id of another branch). */
  family_no: number;
  child_no: number;
  /** Null outside the branches of the transaction. */
  student_id: string | null;
  branch_id: string;
  branch_name: string;
  /** Null for a relative linked to no active student of the transaction's branches. */
  relative_id: string | null;
  main_contact: boolean;
  /** Null outside the branches of the transaction. */
  first_name: string | null;
  last_name: string | null;
  grade: number | null;
  class_name: string | null;
  relative_name: string | null;
  relative_created_at: Date | null;
  own_password: boolean | null;
  first_chat_at: Date | null;
}

export interface FamilyStudentRow {
  /** Null for a child of a branch outside the transaction. */
  id: string | null;
  branchId: string;
  branchName: string;
  firstName: string | null;
  lastName: string | null;
  grade: number | null;
  className: string | null;
  /** Null when the main contact is a relative the transaction may not see. */
  mainRelativeId: string | null;
  /** The relatives the transaction may see. */
  relativeIds: readonly string[];
}

export interface FamilyRelativeRow {
  id: string;
  fullName: string | null;
  createdAt: Date | null;
  ownPassword: boolean;
  firstChatAt: Date | null;
  /** The children of the family of whom the relative is the main contact. */
  responsibleFor: number;
  /** Linked to every child of the family. */
  common: boolean;
}

export interface Family {
  /** The children, in the order of the answer. */
  students: FamilyStudentRow[];
  /** Every relative linked to a child of the family that the transaction may see, by id. */
  relatives: FamilyRelativeRow[];
  /** The proposed responsible relative; null when no relative is linked to every child. */
  proposedRelativeId: string | null;
}

/**
 * Whether the main contacts of the children differ. A main contact the
 * transaction may not see (null) is a relative of other branches only, so it
 * differs from every seen one.
 */
export function mainsDiffer(students: readonly FamilyStudentRow[]): boolean {
  return new Set(students.map((student) => student.mainRelativeId)).size > 1;
}

const byId = <T extends { id: string }>(a: T, b: T): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Earlier first; a missing moment after every given one. */
function earlier(a: Date | null, b: Date | null): number {
  if (a === null && b === null) {
    return 0;
  }
  if (a === null) {
    return 1;
  }
  if (b === null) {
    return -1;
  }
  return a.getTime() - b.getTime();
}

/**
 * The proposal's order of `edge/close-relatives` over the relatives linked to
 * every child: most of the family's children (students outside the family do
 * not count); a password of its own; the chat linked first (open links only,
 * decision 5); the record created first, then the id (decision 5).
 */
export function proposalOrder(a: FamilyRelativeRow, b: FamilyRelativeRow): number {
  if (a.responsibleFor !== b.responsibleFor) {
    return b.responsibleFor - a.responsibleFor;
  }
  if (a.ownPassword !== b.ownPassword) {
    return a.ownPassword ? -1 : 1;
  }
  const chat = earlier(a.firstChatAt, b.firstChatAt);
  if (chat !== 0) {
    return chat;
  }
  const created = earlier(a.createdAt, b.createdAt);
  if (created !== 0) {
    return created;
  }
  return byId(a, b);
}

/**
 * The families of the rows, as `family_links` numbers them, each with its
 * children, the relatives the transaction may see and the proposal. Whether
 * the main contacts differ is left to the caller (`mainsDiffer`), so that a
 * confirm can tell a family fixed meanwhile from one that changed.
 */
export function familiesOf(rows: readonly FamilyLinkRow[]): Family[] {
  const byFamily = new Map<number, Map<number, FamilyStudentRow>>();
  const relatives = new Map<string, FamilyRelativeRow>();
  for (const row of rows) {
    const children = byFamily.get(row.family_no) ?? new Map<number, FamilyStudentRow>();
    byFamily.set(row.family_no, children);
    const child = children.get(row.child_no) ?? {
      id: row.student_id,
      branchId: row.branch_id,
      branchName: row.branch_name,
      firstName: row.first_name,
      lastName: row.last_name,
      grade: row.grade,
      className: row.class_name,
      mainRelativeId: null,
      relativeIds: [],
    };
    if (row.relative_id !== null) {
      child.relativeIds = [...child.relativeIds, row.relative_id];
      if (row.main_contact) {
        child.mainRelativeId = row.relative_id;
      }
      if (!relatives.has(row.relative_id)) {
        relatives.set(row.relative_id, {
          id: row.relative_id,
          fullName: row.relative_name,
          createdAt: row.relative_created_at,
          ownPassword: row.own_password === true,
          firstChatAt: row.first_chat_at,
          responsibleFor: 0,
          common: false,
        });
      }
    }
    children.set(row.child_no, child);
  }
  const families: Family[] = [];
  for (const [, children] of [...byFamily.entries()].sort(([a], [b]) => a - b)) {
    const students = [...children.entries()].sort(([a], [b]) => a - b).map(([, child]) => child);
    if (students.length < 2) {
      continue;
    }
    const ids = new Set(students.flatMap((child) => child.relativeIds));
    const linked = [...ids].sort().map((id): FamilyRelativeRow => {
      const relative = relatives.get(id);
      if (relative === undefined) {
        throw new Error('A relative of the family has no row.');
      }
      return {
        ...relative,
        responsibleFor: students.filter((child) => child.mainRelativeId === id).length,
        common: students.every((child) => child.relativeIds.includes(id)),
      };
    });
    const proposed = linked.filter((relative) => relative.common).sort(proposalOrder)[0];
    families.push({ students, relatives: linked, proposedRelativeId: proposed?.id ?? null });
  }
  return families;
}
