import { removalOf } from './made-in-journal';
import {
  type JournalGrid,
  type JournalLesson,
  type JournalStudent,
  type JournalWork,
  type WorkColumn,
  type WorkSaved,
} from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import {
  StaleDialog,
  storedOf,
  useSaveStates,
  type LastAction,
  type SaveState,
  type StaleCell,
} from './cell-saves';
import {
  addWork,
  invalidateJournal,
  removePlanWork,
  removeWork,
  renamePlanWork,
  renameWork,
  saveLessonTopic,
  saveScores,
  setNotGraded,
  setWorkNotHeld,
  setWorkTotal,
  showTyped,
} from './journal-api';
import type { WorkEntry } from './journal-grid';
import type { AutoSaved } from './autosave';
import { LessonEditor } from './lesson-editor';

/**
 * Classwork and homework in the journal (task 8.1, pull request #217; `07`,
 * Entering data, The total; `09`, In the journal; `edge/journal`, Entering):
 * the numbers typed in the grid, and two dialogs, one for the works of a
 * lesson (works added by hand at a lesson with no plan item, the works marked
 * "not held" with their undo) and one for a work (its total, "not held", the
 * removal of an empty one). A homework is a column of the lesson where it was
 * given (`07`, Homework column), so it is removed at that lesson.
 * The server decides who may enter (`canEnterWorks` of each lesson) and every
 * percent; nothing is calculated here.
 */

/** The column a write names: its stored work, or its plan work and source before its first write. */
export const columnOf = (work: JournalWork): WorkColumn =>
  work.id === null
    ? { planWorkId: work.planWorkId ?? '', sourceLessonId: work.sourceLessonId ?? '' }
    : { workId: work.id };

/** The key of a column in a lesson, for the saved sign of its cells. */
export const workKey = (work: JournalWork) =>
  work.id ?? `${work.planWorkId ?? ''}/${work.sourceLessonId ?? ''}`;

/**
 * Who a work is on the screen, the same before and after its first write: a planned column is its
 * plan work at its source lesson, whose row (`id`) the first total or number makes; a work with
 * no plan work is its row. The key of a field or a tab that must stay drawn through that write
 * (the owner, 5 December 2026: a total saved while typing made the row and drew its field again).
 */
export const workIdentity = (work: JournalWork) =>
  work.planWorkId === null ? (work.id ?? '') : `${work.planWorkId}/${work.sourceLessonId ?? ''}`;

/** What the grid calls to enter numbers and open the dialogs. */
export interface WorksEntry {
  /**
   * Saves a number, "not graded" (a typed "-"), or clears the cell with `null`, on the version
   * the grid read.
   */
  score: (
    lesson: JournalLesson,
    work: JournalWork,
    student: JournalStudent,
    score: WorkEntry,
  ) => void;
  openLesson: (lesson: JournalLesson) => void;
  openWork: (lesson: JournalLesson, work: JournalWork) => void;
  /** Where each number typed in this visit stands, for its sign (task 8.3a). */
  stateOf: (lessonId: string, studentId: string, work: JournalWork) => SaveState | undefined;
  busy: boolean;
  /** Whether a number waits for its save and the journal read after it (lesson mode). */
  waiting: (lessonId: string, studentId: string, work: JournalWork) => boolean;
  /** Sends a number "not saved" again (task 11.38: a tap on the box tries again). */
  retry: (lessonId: string, studentId: string, work: JournalWork) => void;
}

/**
 * The edits of a lesson that lesson mode makes on the page itself (task 11.38; `07`, Lesson mode:
 * "what the lesson card edits is on the page"): the card's own calls, with the correction of a
 * correcting reader on each, and their confirmations. Each answers whether the server took it.
 */
export interface LessonEdits {
  /**
   * Saves the topic (and its code, when codes are on) on the base it was typed on (task 11.44: the
   * topic saved while typing names the topic it replaces, not the lesson of the last read). A call of
   * its own, not the shared change: it switches no other action off and clears no other failure.
   * `changed` when someone else saved another topic since the base (`plan_item_stale`).
   */
  topic: (lesson: JournalLesson, input: TopicSave) => Promise<TopicSaved>;
  /**
   * Adds a work with its title (`work` `null`) or renames one, saved while typing (the owner,
   * 5 December 2026): a call of its own, as the topic's, on the title (and code) it replaces.
   * An added work answers with the id of its plan work.
   */
  title: (
    lesson: JournalLesson,
    kind: JournalWork['kind'],
    work: JournalWork | null,
    input: TitleSave,
  ) => Promise<TitleSaved>;
  /**
   * The total of a work, saved while typing (the owner, 5 December 2026: "Total of CW and HW is not
   * auto saving until outside of the input is tapped"): a call of its own, as the title's. A total
   * over numbers already typed asks first (`total_confirm`); `kept` when the person declines.
   */
  total: (lesson: JournalLesson, work: JournalWork, total: number) => Promise<AutoSaved>;
  /** The numbers and "-" typed in a work's column at a lesson: a total over them asks first. */
  entriesIn: (lesson: JournalLesson, work: JournalWork) => number;
  /** "Not held" (`09`: "the teacher marks it 'not held'"), with the count of its numbers asked first. */
  notHeld: (lesson: JournalLesson, work: JournalWork) => void;
  /** Deletes a work with no numbers and no total, as the card does. */
  remove: (lesson: JournalLesson, work: JournalWork) => void;
  /**
   * "Mark the rest not graded" (`07`, Lesson status: "the teacher can set those cells to 'not
   * graded' in one click"): the empty cells of the students waited for, one bulk action for Undo;
   * `null` when the server refused it (the refusal is shown).
   */
  notGraded: (
    lesson: JournalLesson,
    work: JournalWork,
  ) => Promise<{ filled: number; skipped: number } | null>;
  /** A save or a change of these is on its way: their buttons wait (one action, never sent twice). */
  busy: boolean;
  /** The refusal of the last change, for the tab's status line (the page's alert is below it). */
  failure: unknown;
}

/** A topic sent from lesson mode, on the base it was typed on (task 11.44). */
export interface TopicSave {
  topic: string;
  baseTopic: string;
  /** Left out while the subject's codes are off. */
  code?: string | null;
  baseCode?: string | null;
}

/**
 * `saved`; `changed` when someone else saved another topic since the base; `failed` with no
 * answer or a fault of the server (sent again by a tap); `refused` with the refusal about the
 * value or the lesson, shown under the field (task 11.44, code review finding 1).
 */
export type TopicSaved = 'saved' | 'changed' | 'failed' | { refused: unknown };

/** A title of a work sent while typing, on the title (and code) it replaces. */
export interface TitleSave {
  title: string;
  baseTitle: string;
  /** Left out while the subject's codes are off. */
  code?: string | null;
  baseCode?: string | null;
}

/** As the topic's; `added` names the plan work a title added. */
export type TitleSaved = AutoSaved | { added: string };

/** Faults that a later try may not meet: no answer, or the server's own failure. */
const AGAIN_LATER = new Set(['no_answer', 'internal_error']);

/** A typed number on its way: the key is made once and sent again on a retry. */
interface TypedNumber {
  lessonId: string;
  column: WorkColumn;
  /** The column's key in the lesson and its place there, for the sign and the shown value. */
  cell: string;
  workIndex: number;
  kind: JournalWork['kind'];
  studentId: string;
  score: number | null;
  /** A "-": the cell is "not graded" (`score` is `null`). */
  notGraded: boolean;
  version: number | null;
  key: string;
}

/** The name of a work in a sentence: the plan's title, or "CW 2" / "HW 1". */
export function useWorkName(): (work: JournalWork) => string {
  const { t } = useTranslation();
  return (work) =>
    work.title ??
    (work.kind === 'classwork'
      ? t('journal.grid.classworkShort', { number: work.position })
      : t('journal.grid.homeworkShort', { number: work.position }));
}

const confirmCode = (error: unknown, code: string): error is ApiFailure =>
  error instanceof ApiFailure && error.code === code;

export function useWorksEntry(
  grid: JournalGrid,
  record: (action: LastAction) => void = () => undefined,
  /** Task 8.4: the correction a save of a lesson carries, if any. */
  correctionOf: (lessonId: string) => { reason: string } | undefined = () => undefined,
): {
  works: WorksEntry;
  edits: LessonEdits;
  dialogs: React.JSX.Element;
} {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const nameOfWork = useWorkName();
  const [failure, setFailure] = useState<unknown>(null);
  const [lessonOpen, setLessonOpen] = useState<string | null>(null);
  const [workOpen, setWorkOpen] = useState<{ lessonId: string; key: string } | null>(null);
  const studentName = (id: string) => {
    const found = grid.students.find((one) => one.id === id);
    return found === undefined ? '' : `${found.lastName} ${found.firstName}`;
  };

  const done = async () => {
    await invalidateJournal(queryClient);
  };

  // Task 8.3a: the sign of each typed number, the retry of one with no answer, both values.
  const saves = useSaveStates();
  const [stale, setStale] = useState<{ input: TypedNumber; cell: StaleCell } | null>(null);
  // The numbers whose save and the read after it are on their way: a second number for the
  // same cell sent before the read lands would carry the old version.
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const signKey = (lessonId: string, studentId: string, cell: string) =>
    `${lessonId}/${studentId}/${cell}`;

  const score = useMutation({
    mutationFn: (input: TypedNumber) =>
      saveScores(
        input.lessonId,
        {
          saves: [
            {
              studentId: input.studentId,
              column: input.column,
              score: input.score,
              ...(input.notGraded ? { notGraded: true as const } : {}),
              version: input.version,
            },
          ],
          ...(correctionOf(input.lessonId) === undefined
            ? {}
            : { correction: correctionOf(input.lessonId) }),
        },
        input.key,
      ),
    onMutate: (input) => {
      setFailure(null);
      showTyped(queryClient, {
        lessonId: input.lessonId,
        studentId: input.studentId,
        workIndex: input.workIndex,
        value: input.score,
        notGraded: input.notGraded,
      });
      saves.set(signKey(input.lessonId, input.studentId, input.cell), 'saving');
      setInFlight((now) => new Set(now).add(signKey(input.lessonId, input.studentId, input.cell)));
    },
    // After `onSuccess` and its read of the journal, or after a failure.
    onSettled: (_answer, _error, input) => {
      setInFlight((now) => {
        const next = new Set(now);
        next.delete(signKey(input.lessonId, input.studentId, input.cell));
        return next;
      });
    },
    onSuccess: async (answer, input) => {
      const key = signKey(input.lessonId, input.studentId, input.cell);
      saves.set(key, 'saved');
      saves.keepUnsent(key, null);
      record({
        lessonId: input.lessonId,
        cells: answer.cells.map((one) => ({
          studentId: one.studentId,
          workId: one.workId,
          version: one.version,
        })),
      });
      await done();
    },
    onError: async (error, input) => {
      const key = signKey(input.lessonId, input.studentId, input.cell);
      if (
        error instanceof ApiFailure &&
        (error.code === 'no_answer' || error.code === 'app_outdated')
      ) {
        saves.set(key, 'failed');
        saves.keepUnsent(key, { retry: () => score.mutate(input) });
        return;
      }
      // Task 11.24, decision 9: an entry sent against a lesson that no longer shows its work (a
      // homework typed at its old check lesson before the move) stays "not saved" with the
      // reason; the teacher types it again at the lesson where the homework was given.
      if (error instanceof ApiFailure && error.code === 'work_not_in_lesson') {
        saves.set(key, 'failed');
        saves.keepUnsent(key, { retry: () => score.mutate(input) });
        setFailure(error);
        return;
      }
      saves.set(key, null);
      saves.keepUnsent(key, null);
      if (error instanceof ApiFailure && error.code === 'cell_stale') {
        setStale({
          input,
          cell: {
            student: studentName(input.studentId),
            attendance: false,
            workKind: input.kind,
            mine: input.score,
            stored: storedOf(error),
          },
        });
      } else {
        setFailure(error);
      }
      await done();
    },
  });

  /** A change that may ask a confirmation first (a total with numbers, "not held" with numbers). */
  const change = useMutation({
    mutationFn: async (input: {
      run: (confirmed: boolean) => Promise<unknown>;
      ask: (error: ApiFailure) => Promise<boolean>;
      code?: string;
    }) => {
      try {
        return await input.run(false);
      } catch (error) {
        if (input.code !== undefined && confirmCode(error, input.code)) {
          if (!(await input.ask(error))) return null;
          return input.run(true);
        }
        throw error;
      }
    },
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: done,
    onError: async (error) => {
      setFailure(error);
      await done();
    },
  });

  /** "Mark the rest not graded": one action, sent once while it is on its way (`edge/journal`). */
  // Read at the tap itself: a second tap can come before the button is drawn switched off.
  const resting = useRef(false);
  const rest = useMutation({
    mutationFn: (input: { lessonId: string; workId: string }) =>
      setNotGraded(input.lessonId, {
        workIds: [input.workId],
        ...(correctionOf(input.lessonId) === undefined
          ? {}
          : { correction: correctionOf(input.lessonId) }),
      }),
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: async (answer, input) => {
      // One bulk action for Undo (`edge/journal`: "one cell or one bulk action").
      record({
        lessonId: input.lessonId,
        cells: answer.filled.map((one) => ({
          studentId: one.studentId,
          workId: one.workId,
          version: one.version,
        })),
      });
      await done();
    },
    onError: async (error) => {
      setFailure(error);
      await done();
    },
  });

  const { mutate: saveScore, isPending: scoring } = score;
  const { states, retry: retryCell } = saves;
  const { mutate: run, isPending: changing } = change;

  const works = useMemo(
    (): WorksEntry => ({
      score: (lesson, work, student, value) => {
        const index = grid.lessons.findIndex((one) => one.id === lesson.id);
        const at = lesson.works.findIndex((one) => workKey(one) === workKey(work));
        saveScore({
          lessonId: lesson.id,
          column: columnOf(work),
          cell: workKey(work),
          workIndex: at,
          kind: work.kind,
          studentId: student.id,
          score: value === 'notGraded' ? null : value,
          notGraded: value === 'notGraded',
          version: student.cells[index]?.works[at]?.version ?? null,
          key: crypto.randomUUID(),
        });
      },
      stateOf: (lessonId, studentId, work) =>
        states.get(signKey(lessonId, studentId, workKey(work))),
      openLesson: (lesson) => {
        setLessonOpen(lesson.id);
      },
      // A work's header opens the lesson's editor at that work.
      openWork: (lesson, work) => {
        setLessonOpen(lesson.id);
        setWorkOpen({ lessonId: lesson.id, key: workKey(work) });
      },
      busy: scoring || changing,
      waiting: (lessonId, studentId, work) =>
        inFlight.has(signKey(lessonId, studentId, workKey(work))),
      retry: (lessonId, studentId, work) => {
        retryCell(signKey(lessonId, studentId, workKey(work)));
      },
    }),
    [grid.lessons, saveScore, scoring, changing, states, retryCell, inFlight],
  );

  const lesson = grid.lessons.find((one) => one.id === lessonOpen);
  const indexOf = (target: JournalLesson) => grid.lessons.findIndex((one) => one.id === target.id);

  /** The numbers and "-" typed in a work's column at a lesson, as the grid holds them. */
  const entriesIn = (target: JournalLesson, chosen: JournalWork): number => {
    const index = indexOf(target);
    const at = target.works.findIndex((one) => workKey(one) === workKey(chosen));
    if (index < 0 || at < 0) return 0;
    return grid.students.filter((student) => {
      const typed = student.cells[index]?.works[at];
      return typed !== undefined && (typed.score !== null || typed.notGraded);
    }).length;
  };

  // The row and the version of each work after its last change saved while typing (a total, a
  // rename), by its key: the next save may be sent before the journal read after the last one is
  // drawn, and a planned column's first total makes its row.
  const rows = useRef(new Map<string, { id: string; version: number }>());
  /** The column and the version a change of a work is sent on: the newest the page knows. */
  const sentOn = (chosen: JournalWork): { column: WorkColumn; version: number | null } => {
    const known = rows.current.get(workIdentity(chosen));
    if (known === undefined || (chosen.version !== null && chosen.version >= known.version)) {
      return { column: columnOf(chosen), version: chosen.version };
    }
    return { column: { workId: known.id }, version: known.version };
  };
  // A total refused because numbers are over it: the names line under the grid.
  const [below, setBelow] = useState<unknown>(null);

  const saveTotalOn = async (
    target: JournalLesson,
    chosen: JournalWork,
    total: number,
  ): Promise<AutoSaved> => {
    const send = (confirmed: boolean) =>
      setWorkTotal(target.id, {
        ...sentOn(chosen),
        total,
        confirm: confirmed,
        ...withCorrection(target.id),
      });
    try {
      let saved: WorkSaved;
      try {
        saved = await send(false);
      } catch (error) {
        if (!confirmCode(error, 'total_confirm')) throw error;
        const sure = await confirm({
          title: t('journal.works.confirmTotalTitle'),
          text: t('journal.works.confirmTotalText'),
          names: (error.details ?? []).flatMap((detail) =>
            detail.workScore === undefined || detail.recordId === undefined
              ? []
              : [
                  t('journal.works.confirmTotalLine', {
                    student: studentName(detail.recordId),
                    score: detail.workScore.score,
                    before: detail.workScore.percentBefore ?? '—',
                    after: detail.workScore.percentAfter ?? '—',
                  }),
                ],
          ),
          action: t('journal.works.confirmTotalAction'),
        });
        if (!sure) return 'kept';
        saved = await send(true);
      }
      rows.current.set(workIdentity(chosen), { id: saved.id, version: saved.version });
      setBelow(null);
      await invalidateJournal(queryClient);
      return 'saved';
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'total_below_numbers') setBelow(error);
      return typedFailure(error);
    }
  };

  /**
   * Deletes a work made in the journal at the lesson that shows it (the owner, 2 December 2026,
   * task 11.43): while no student has a number or "-" in it, with its total or not, from the plan
   * too. A work of the plan is never deleted here: it is marked "not held" (`notHeld`), and the
   * server refuses the delete (`work_planned_delete`).
   */
  const deleteAt = (target: JournalLesson, chosen: JournalWork, name: string) => {
    const remove = () => {
      const planWorkId = chosen.planWorkId;
      if (planWorkId !== null) {
        run({
          run: () => removePlanWork(target.id, planWorkId),
          ask: () => Promise.resolve(false),
        });
        return;
      }
      const id = chosen.id;
      if (id !== null)
        run({ run: () => removeWork(target.id, id), ask: () => Promise.resolve(false) });
    };
    if (chosen.total === null) {
      remove();
      return;
    }
    // A total set is the teacher's choice too: asked once, as a change that cannot be undone.
    void confirm({
      title: t('journal.editor.deleteTitle', { name }),
      text: t('journal.editor.deleteText'),
      action: t('journal.editor.deleteAction'),
      destructive: true,
    }).then((sure) => {
      if (sure) remove();
    });
  };

  const withCorrection = (lessonId: string) =>
    correctionOf(lessonId) === undefined ? {} : { correction: correctionOf(lessonId) };

  // Task 11.44: lesson mode's topic, saved while typing, outside the shared change (plan decision
  // of the review: a save per pause switched off "All present" and cleared other failures).
  const saveTopicOn = async (target: JournalLesson, input: TopicSave): Promise<TopicSaved> => {
    try {
      await saveLessonTopic(target.id, {
        topic: input.topic,
        baseTopic: input.baseTopic,
        ...(input.code === undefined
          ? {}
          : { topicCode: input.code, baseTopicCode: input.baseCode ?? null }),
        ...withCorrection(target.id),
      });
      await invalidateJournal(queryClient);
      return 'saved';
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'plan_item_stale') {
        // The topic someone else saved is read before the person is asked (review finding 5).
        await invalidateJournal(queryClient);
        return 'changed';
      }
      void invalidateJournal(queryClient);
      return error instanceof ApiFailure && !AGAIN_LATER.has(error.code)
        ? { refused: error }
        : 'failed';
    }
  };

  /** The answer of a failed call of a field saved while typing, as the topic's. */
  const typedFailure = (error: unknown): AutoSaved => {
    void invalidateJournal(queryClient);
    return error instanceof ApiFailure && !AGAIN_LATER.has(error.code)
      ? { refused: error }
      : 'failed';
  };

  // The owner, 5 December 2026: the title of a work saved while typing, outside the shared change
  // (as the topic's, task 11.44): a save per pause switches no other action off.
  const saveTitleOn = async (
    target: JournalLesson,
    kind: JournalWork['kind'],
    chosen: JournalWork | null,
    input: TitleSave,
  ): Promise<TitleSaved> => {
    try {
      if (chosen === null) {
        const added = await addWork(target.id, {
          kind,
          title: input.title,
          ...(input.code === undefined || input.code === null ? {} : { code: input.code }),
          ...withCorrection(target.id),
        });
        await invalidateJournal(queryClient);
        return { added: added.planWorkId };
      }
      const planWorkId = chosen.planWorkId;
      if (planWorkId !== null) {
        await renamePlanWork(target.id, planWorkId, {
          title: input.title,
          baseTitle: input.baseTitle,
          // Task 11.27: the code on the code read; left out while the subject's codes are off.
          ...(input.code === undefined
            ? {}
            : { code: input.code, baseCode: input.baseCode ?? null }),
        });
      } else if (chosen.id !== null) {
        const id = chosen.id;
        const version = sentOn(chosen).version ?? 1;
        const saved = await renameWork(target.id, id, { title: input.title, version });
        rows.current.set(workIdentity(chosen), { id, version: saved.version });
      } else {
        return 'failed';
      }
      await invalidateJournal(queryClient);
      return 'saved';
    } catch (error) {
      return typedFailure(error);
    }
  };

  /** "Not held" of a work of the plan (`07`, Lesson mode: "A planned work that was not done is marked not held"). */
  const notHeldAt = (target: JournalLesson, chosen: JournalWork) => {
    const count = entriesIn(target, chosen);
    const name = nameOfWork(chosen);
    run({
      code: 'not_held_confirm',
      run: (confirmed) =>
        setWorkNotHeld(target.id, {
          column: columnOf(chosen),
          notHeld: true,
          version: chosen.version,
          confirm: confirmed,
          ...withCorrection(target.id),
        }),
      // `edge/journal`: "A confirmation names the count."
      ask: () =>
        confirm({
          title: t('journal.lessonMode.notHeldTitle', { name }),
          text: t('journal.lessonMode.notHeldNumbers', { count }),
          action: t('journal.lessonMode.notHeld'),
        }),
    });
  };

  const edits: LessonEdits = {
    topic: saveTopicOn,
    title: saveTitleOn,
    total: saveTotalOn,
    entriesIn,
    notHeld: (target, chosen) => {
      notHeldAt(target, chosen);
    },
    remove: (target, chosen) => {
      deleteAt(target, chosen, nameOfWork(chosen));
    },
    notGraded: async (target, chosen) => {
      const workId = chosen.id;
      if (workId === null || resting.current) return null;
      resting.current = true;
      try {
        const answer = await rest.mutateAsync({ lessonId: target.id, workId });
        return { filled: answer.filled.length, skipped: answer.skipped.length };
      } catch {
        return null;
      } finally {
        resting.current = false;
      }
    },
    busy: scoring || changing || rest.isPending,
    failure,
  };

  const refusedTotal = below ?? failure;
  const aboveTotal =
    refusedTotal instanceof ApiFailure && refusedTotal.code === 'total_below_numbers'
      ? (refusedTotal.details ?? []).flatMap((detail) =>
          detail.recordId === undefined ? [] : [studentName(detail.recordId)],
        )
      : [];

  const dialogs = (
    <>
      {saves.notice}
      <FailureAlert error={failure} />
      {stale !== null && (
        <StaleDialog
          cells={[stale.cell]}
          onKeep={() => {
            setStale(null);
          }}
          onMine={() => {
            const { input, cell } = stale;
            setStale(null);
            saveScore({
              ...input,
              version: cell.stored?.version ?? null,
              key: crypto.randomUUID(),
            });
          }}
        />
      )}
      {aboveTotal.length > 0 && (
        <p className="text-sm" data-above-total="true">
          {t('journal.works.aboveTotal', { names: aboveTotal.join(', ') })}
        </p>
      )}
      {lesson !== undefined && (
        <LessonEditor
          lesson={lesson}
          grid={grid}
          language={i18n.language}
          busy={changing}
          failure={failure}
          focusKey={workOpen?.lessonId === lesson.id ? workOpen.key : null}
          nameOfWork={nameOfWork}
          keyOf={workKey}
          edits={edits}
          onDelete={(chosen) => {
            deleteAt(lesson, chosen, nameOfWork(chosen));
          }}
          onNotHeld={(chosen) => {
            notHeldAt(lesson, chosen);
          }}
          removalOf={(chosen) => removalOf(lesson, chosen, entriesIn(lesson, chosen))}
          onClose={() => {
            setLessonOpen(null);
            setWorkOpen(null);
          }}
        />
      )}
    </>
  );

  return { works, edits, dialogs };
}
