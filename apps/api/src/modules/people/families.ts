/**
 * Brothers and sisters with different responsible relatives (task 11.33;
 * `edge/close-relatives`: "Brothers and sisters are students who share a
 * linked relative ... The Super Admin sees every family whose main contacts
 * differ and a proposed responsible relative for each: a relative linked to
 * every child; among those, the one already responsible for most of the
 * children; then the one whose account has a password of its own; then the
 * one whose chat was linked first; then the record created first"). Pure: no
 * database, no clock. A family is the connected group of students linked
 * through shared relatives (plan of #421, decision 2), worked out on every
 * read and never stored.
 */

/** One live link as `family_links` of 0199 answers it. */
export interface FamilyLinkRow {
  student_id: string;
  branch_id: string;
  branch_name: string;
  relative_id: string;
  main_contact: boolean;
  /** Null outside the branches of the transaction. */
  first_name: string | null;
  last_name: string | null;
  grade: number | null;
  class_name: string | null;
  /** Null when the relative has no live link to an active student of the transaction's branches. */
  relative_name: string | null;
  relative_created_at: Date | null;
  own_password: boolean | null;
  first_chat_at: Date | null;
}

export interface FamilyStudentRow {
  id: string;
  branchId: string;
  branchName: string;
  firstName: string | null;
  lastName: string | null;
  grade: number | null;
  className: string | null;
  mainRelativeId: string;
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
  /** The children, by id. */
  students: FamilyStudentRow[];
  /** Every relative linked to a child of the family, by id. */
  relatives: FamilyRelativeRow[];
  /** The proposed responsible relative; null when no relative is linked to every child. */
  proposedRelativeId: string | null;
}

/** Whether the main contacts of the children differ. */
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
 * The families of the rows: students joined by the relatives they share,
 * every family of 2 or more children, sorted by the id of its first child,
 * each with its relatives and its proposal. Whether the main contacts differ
 * is left to the caller (`mainsDiffer`), so that a confirm can tell a family
 * fixed meanwhile from one that changed.
 */
export function familiesOf(rows: readonly FamilyLinkRow[]): Family[] {
  const students = new Map<string, FamilyStudentRow>();
  const relatives = new Map<string, FamilyRelativeRow>();
  const studentsOfRelative = new Map<string, string[]>();
  for (const row of rows) {
    const student = students.get(row.student_id) ?? {
      id: row.student_id,
      branchId: row.branch_id,
      branchName: row.branch_name,
      firstName: row.first_name,
      lastName: row.last_name,
      grade: row.grade,
      className: row.class_name,
      mainRelativeId: '',
      relativeIds: [],
    };
    student.relativeIds = [...student.relativeIds, row.relative_id];
    if (row.main_contact) {
      student.mainRelativeId = row.relative_id;
    }
    students.set(row.student_id, student);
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
    studentsOfRelative.set(row.relative_id, [
      ...(studentsOfRelative.get(row.relative_id) ?? []),
      row.student_id,
    ]);
  }
  // Union-find over the students, joined through each relative's students.
  const parent = new Map<string, string>([...students.keys()].map((id) => [id, id]));
  const root = (id: string): string => {
    let at = id;
    for (;;) {
      const up = parent.get(at);
      if (up === undefined || up === at) {
        return at;
      }
      at = up;
    }
  };
  for (const ids of studentsOfRelative.values()) {
    const [first, ...rest] = ids;
    if (first === undefined) {
      continue;
    }
    for (const id of rest) {
      const a = root(first);
      const b = root(id);
      if (a !== b) {
        // The smaller id is the root: the result does not depend on the row order.
        if (a < b) {
          parent.set(b, a);
        } else {
          parent.set(a, b);
        }
      }
    }
  }
  const groups = new Map<string, FamilyStudentRow[]>();
  for (const student of students.values()) {
    const key = root(student.id);
    groups.set(key, [...(groups.get(key) ?? []), student]);
  }
  const families: Family[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }
    const children = [...group].sort(byId);
    const ids = new Set(children.flatMap((child) => child.relativeIds));
    const linked = [...ids].sort().map((id): FamilyRelativeRow => {
      const relative = relatives.get(id);
      if (relative === undefined) {
        throw new Error('A relative of the family has no row.');
      }
      return {
        ...relative,
        responsibleFor: children.filter((child) => child.mainRelativeId === id).length,
        common: children.every((child) => child.relativeIds.includes(id)),
      };
    });
    const proposed = linked.filter((relative) => relative.common).sort(proposalOrder)[0];
    families.push({
      students: children,
      relatives: linked,
      proposedRelativeId: proposed?.id ?? null,
    });
  }
  const first = (family: Family): string => family.students[0]?.id ?? '';
  return families.sort((a, b) => (first(a) < first(b) ? -1 : first(a) > first(b) ? 1 : 0));
}
