/**
 * Task 11.10: a student's UID is given by the system once the class and the contract are there,
 * so a stored or answered UID may be empty. A test that set up a student with both reads the
 * UID through this, which fails the test when none was given.
 */
export function givenUid(uid: string | null): string {
  if (uid === null) {
    throw new Error('The student has no UID: the class or the contract is missing.');
  }
  return uid;
}

/** A student record whose UID was given (`givenUid`). */
export function withUid<T extends { uid: string | null }>(student: T): T & { uid: string } {
  return { ...student, uid: givenUid(student.uid) };
}
