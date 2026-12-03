import type { JournalLesson, JournalWork } from '@sodiq/shared';

/**
 * Task 11.43 (the owner, 2 December 2026): a work made in the journal, added by hand (unplanned)
 * or written into the plan from the journal (`addedInJournal`), is deleted while no student has a
 * number or "-" in it and is never marked "not held"; a work of the plan is marked "not held" and
 * never deleted. The server decides both (`work_planned_delete`, `work_added_in_journal`).
 */
export const madeInJournal = (lesson: JournalLesson, work: JournalWork): boolean =>
  work.unplanned || (work.planWorkId !== null && lesson.addedInJournal.includes(work.planWorkId));

/** What a work's menu offers: Delete, "Not held", or neither (a work made here holding entries). */
export const removalOf = (
  lesson: JournalLesson,
  work: JournalWork,
  entries: number,
): 'delete' | 'notHeld' | null =>
  madeInJournal(lesson, work) ? (entries === 0 ? 'delete' : null) : 'notHeld';
