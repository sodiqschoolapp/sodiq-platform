import {
  PLAN_TOPIC_MAX_LENGTH,
  WORK_TITLE_MAX,
  WORK_TOTAL_MAX,
  WORK_TOTAL_MIN,
  planWorkRenameSchema,
  timeText,
  unlockCreateSchema,
  workTitleLength,
  classworkClosedFor,
  type AttendanceMark,
  type JournalGrid,
  type JournalLesson,
  type JournalStudent,
  type JournalWork,
} from '@sodiq/shared';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from 'cn';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RequiredMark } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import {
  AddIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ErrorIcon,
  MoreHorizIcon,
} from '@/components/icons';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { FIELD, FOCUS_RING, PANEL, QUICK, SECTION_TITLE } from '@/components/ui/control';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { schoolDateText, weekdayName } from '@/lib/dates';
import type { AttendanceEntry } from './attendance-entry';
import type { SaveState } from './cell-saves';
import { ReasonDialog, useDrafts } from './edit-period';
import { weekdayOf } from './journal-grid';
import { LessonModeScore, SaveMark } from './lesson-mode-score';
import { removalOf } from './made-in-journal';
import { invalidateUnlocks, requestLessonUnlock } from './unlocks-api';
import { readWorkAmount, refusalText, type NumberRefusal } from './work-amount';
import { useWorkLabel } from './work-kind-tag';
import { useWorkName, workKey, type LessonEdits, type WorksEntry } from './works-entry';
import { failureText } from '@/api/failure-text';

/**
 * Lesson mode (task 11.38; `07`, Entering data, Lesson mode, as the owner's spec change of
 * 2 December 2026 wrote it; proposal §1): one lesson at a time, on a phone and by the switch on a
 * wider screen. The lesson's head with the lessons before and after a tap away; the topic as a
 * field under the rules of the lesson card (`canEnterWorks`; plan decision 1: read only with "Ask
 * to edit this lesson", the unlock request, where the reader may no longer enter it); three tabs
 * always shown, attendance, classwork and homework, each with the students marked out of the
 * students to mark; a work made by typing its title, "+" for another; the four attendance words;
 * a sign inside each box and one status line per tab, in space that is always there.
 *
 * Every write goes through the card's and the grid's own calls (`LessonEdits`, `WorksEntry`,
 * `AttendanceEntry`), so the server decides each one and a correction carries its reason. Nothing
 * is calculated here but the counters of the tabs, which count entries, not results.
 */

/** The mark each word saves, in the order of the buttons (`07`, Attendance in words). */
const WORDS: readonly { mark: AttendanceMark; word: 'present' | 'absent' | 'late' | 'skipped' }[] =
  [
    { mark: 1, word: 'present' },
    { mark: 0, word: 'absent' },
    { mark: 2, word: 'late' },
    { mark: 3, word: 'skipped' },
  ];

/**
 * The chosen button: a light tint with its text in the mark's colour, never a solid fill (`07`;
 * `docs/design-system.md`, Status labels, task 11.38).
 */
export const CHOSEN_TINT: Readonly<Record<AttendanceMark, string>> = {
  1: 'bg-success-bg text-success',
  0: 'bg-destructive-bg text-destructive',
  2: 'bg-warning-bg text-warning',
  3: 'bg-destructive-bg text-destructive',
};

/** Up to this many works of a kind at a lesson (`edge/journal`: "at most 10 classworks"). */
const KIND_MAX = 10;

type Kind = JournalWork['kind'];

/** A tab: attendance, a work of the lesson, or an empty tab of a kind that adds a work. */
type Tab =
  | { key: 'attendance' }
  | { key: string; kind: Kind; work: JournalWork; at: number; number: number }
  | { key: string; kind: Kind; work: null; number: number };

/** The students the counters count: an open cell, not exempt (`07`: "exempt students are not counted"). */
const toMark = (student: JournalStudent, index: number) => {
  const cell = student.cells[index];
  return cell !== undefined && !cell.closed && cell.exempt === null;
};

/** A number or "not graded" in a work's cell. */
const entered = (student: JournalStudent, index: number, at: number) => {
  const typed = student.cells[index]?.works[at];
  return typed !== undefined && (typed.score !== null || typed.notGraded);
};

/**
 * The counter of a tab (plan decision 3, review correction 1): attendance counts a mark out of the
 * students to mark; a work counts a number or "not graded" out of the students it waits for, with
 * a student who has an entry counted whatever their mark. Task 11.43 (the owner, 2 December 2026;
 * `waitedForWork` of the server): a homework waits for every student to mark (0/18 for 18); a
 * classwork for the present and late students, as the server waits for them (build decision: the
 * plan's decision 8 also counted students not marked yet, which the server does not wait for and
 * "Mark the rest not graded" does not fill). So "Mark the rest not graded" brings a work to its
 * full count.
 */
export function tabCount(
  students: readonly JournalStudent[],
  index: number,
  at: number | null,
  kind: Kind = 'classwork',
): { done: number; of: number } {
  const marked = students.filter((one) => toMark(one, index));
  if (at === null) {
    return {
      done: marked.filter((one) => one.cells[index]?.mark !== null).length,
      of: marked.length,
    };
  }
  const waited = marked.filter((one) => {
    const mark = one.cells[index]?.mark;
    return kind === 'homework' || mark === 1 || mark === 2 || entered(one, index, at);
  });
  return { done: waited.filter((one) => entered(one, index, at)).length, of: waited.length };
}

export function LessonMode({
  grid,
  lesson: first,
  students,
  entry,
  works,
  edits,
}: {
  grid: JournalGrid;
  lesson: JournalLesson | null;
  students: readonly JournalStudent[];
  entry: AttendanceEntry;
  works: WorksEntry;
  edits: LessonEdits;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const workName = useWorkName();
  // The lesson shown: the nearest to the date at first, then the one the arrows move to.
  const [lessonId, setLessonId] = useState(first?.id ?? null);
  const [chosen, setChosen] = useState('attendance');
  // The empty tabs "+" added, per kind, until their title is typed (plan decision 5).
  const [added, setAdded] = useState<Readonly<Record<Kind, number>>>({
    classwork: 0,
    homework: 0,
  });
  const lesson = grid.lessons.find((one) => one.id === lessonId) ?? first;
  if (lesson === null) {
    return (
      <div className={PANEL}>
        <EmptyState text={t('journal.page.noLessons')} />
      </div>
    );
  }
  const index = grid.lessons.indexOf(lesson);
  const before = grid.lessons[index - 1];
  const after = grid.lessons[index + 1];
  const moveTo = (other: JournalLesson) => {
    setLessonId(other.id);
    setChosen('attendance');
    setAdded({ classwork: 0, homework: 0 });
  };
  const today = lesson.date === grid.today;
  const status = lesson.status === null ? null : t(`journal.lessonStatus.${lesson.status}`);
  // An attendance-only journal has no marks (`05`) and no plan (`09`): attendance only (9b).
  const graded = !grid.journal.attendanceOnly;
  const edit = lesson.canEnterWorks;

  const tabsOf = (kind: Kind): Tab[] => {
    const own = lesson.works.flatMap((work, at) => (work.kind === kind ? [{ work, at }] : []));
    const real: Tab[] = own.map(({ work, at }, place) => ({
      key: `work:${workKey(work)}`,
      kind,
      work,
      at,
      number: place + 1,
    }));
    // A kind with no work keeps one empty tab; "+" adds more while the reader enters works.
    const empties = (own.length === 0 ? 1 : 0) + (edit ? added[kind] : 0);
    const room = Math.max(0, KIND_MAX - own.length);
    return [
      ...real,
      ...Array.from({ length: Math.min(empties, Math.max(room, own.length === 0 ? 1 : 0)) }).map(
        (_, place): Tab => ({
          key: `new:${kind}:${String(own.length + place)}`,
          kind,
          work: null,
          number: own.length + place + 1,
        }),
      ),
    ];
  };
  const tabs: Tab[] = [
    { key: 'attendance' },
    ...(graded ? [...tabsOf('classwork'), ...tabsOf('homework')] : []),
  ];
  // A tab whose work went (not held, deleted, another lesson) falls back to attendance; "last:"
  // names the newest work of a kind, just added through a tab's title.
  const lastOf = (kind: Kind) =>
    [...tabs].reverse().find((tab) => 'kind' in tab && tab.kind === kind && tab.work !== null);
  const tab =
    (chosen.startsWith('last:')
      ? lastOf(chosen.slice(5) as Kind)
      : tabs.find((one) => one.key === chosen)) ?? tabs[0];
  const shown: Tab = tab ?? { key: 'attendance' };

  const tabName = (one: Tab) =>
    'kind' in one
      ? one.number === 1
        ? t(`journal.lessonMode.tabs.${one.kind}`)
        : t('journal.lessonMode.tabs.numbered', {
            kind: t(`journal.lessonMode.tabs.${one.kind}`),
            number: one.number,
          })
      : t('journal.lessonMode.tabs.attendance');
  const countOf = (one: Tab) =>
    'kind' in one
      ? tabCount(students, index, one.work === null ? -1 : one.at, one.kind)
      : tabCount(students, index, null);

  return (
    <section
      className={`${PANEL} grid gap-4 max-sm:px-4`}
      data-lesson-mode={lesson.id}
      aria-labelledby={`lesson-mode-${lesson.id}`}
    >
      {/* The lesson, with the lessons before and after it a tap away. */}
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="icon"
          aria-label={t('journal.lessonMode.previousLesson')}
          title={t('journal.lessonMode.previousLesson')}
          disabled={before === undefined}
          onClick={() => {
            if (before !== undefined) moveTo(before);
          }}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <div
          className={cn(
            'grid min-w-0 flex-1 gap-0.5 rounded-lg px-3 py-1.5 text-center',
            today && 'bg-today',
          )}
          aria-current={today ? 'date' : undefined}
          data-lesson-mode-today={today ? 'true' : undefined}
        >
          <h2 id={`lesson-mode-${lesson.id}`} className={SECTION_TITLE}>
            {today ? t('journal.grid.today') : weekdayName(language, weekdayOf(lesson.date))},{' '}
            {schoolDateText(lesson.date, language, false)}
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            {[
              lesson.slot === null ? null : t('journal.grid.slot', { number: lesson.slot }),
              `${timeText(lesson.start)}–${timeText(lesson.end)}`,
            ]
              .filter((part) => part !== null)
              .join(' · ')}
          </p>
          {/* The status changes as the teacher enters: a line of its own, one line always, so the
              list under it never moves (`07`, Saving: "never moves the layout"). */}
          <p className="h-5 truncate text-sm text-muted-foreground" data-lesson-mode-state="true">
            {status}
          </p>
          {lesson.cancelled !== null && (
            <p className="text-sm font-semibold text-muted-foreground">
              {lesson.cancelled.reason === null
                ? t('journal.grid.cancelled')
                : t('journal.grid.cancelledReason', { reason: lesson.cancelled.reason })}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          size="icon"
          aria-label={t('journal.lessonMode.nextLesson')}
          title={t('journal.lessonMode.nextLesson')}
          disabled={after === undefined}
          onClick={() => {
            if (after !== undefined) moveTo(after);
          }}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>
      {graded && (
        <TopicField
          // A new lesson, or a topic changed by someone else, starts the field again.
          key={`${lesson.id}|${lesson.topic ?? ''}|${lesson.topicCode ?? ''}`}
          lesson={lesson}
          codesOn={grid.journal.codesOn}
          edits={edits}
        />
      )}
      {/* Three tabs, always shown, each with its counter (`07`, Lesson mode). */}
      <div
        role="tablist"
        aria-label={t('journal.lessonMode.tabs.label')}
        className="flex gap-1 overflow-x-auto rounded-lg bg-accent p-1"
        data-lesson-mode-tabs="true"
      >
        {tabs.map((one) => {
          const count = countOf(one);
          const selected = one.key === shown.key;
          return (
            <button
              key={one.key}
              type="button"
              role="tab"
              id={`lesson-tab-${one.key}`}
              aria-selected={selected}
              aria-controls="lesson-mode-panel"
              data-lesson-mode-tab={'kind' in one ? one.kind : 'attendance'}
              className={cn(
                // The segmented control of `docs/design-system.md`: the chosen item white with
                // navy text on the accent track, 32 high (44 at phone width).
                'flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold max-sm:min-h-11',
                QUICK,
                FOCUS_RING,
                selected ? 'bg-card text-foreground' : 'text-muted-foreground hover:bg-card/60',
              )}
              onClick={() => {
                setChosen(one.key);
              }}
            >
              <span>{tabName(one)}</span>
              <span className="tabular-nums" data-lesson-mode-count="true">
                {t('journal.lessonMode.tabs.counter', { done: count.done, of: count.of })}
              </span>
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id="lesson-mode-panel"
        aria-labelledby={`lesson-tab-${shown.key}`}
        className="grid gap-3"
      >
        {'kind' in shown ? (
          <WorkTab
            // A field of its own for each work: what is typed stays with its work.
            key={shown.key}
            grid={grid}
            lesson={lesson}
            index={index}
            tab={shown}
            name={shown.work === null ? tabName(shown) : workName(shown.work)}
            students={students}
            works={works}
            edits={edits}
            canAdd={
              edit &&
              shown.work !== null &&
              tabs.every(
                (one) => !('kind' in one) || one.kind !== shown.kind || one.work !== null,
              ) &&
              lesson.works.filter((one) => one.kind === shown.kind).length < KIND_MAX
            }
            onAdd={() => {
              const kind = shown.kind;
              setAdded((now) => ({ ...now, [kind]: now[kind] + 1 }));
              setChosen(
                `new:${kind}:${String(lesson.works.filter((one) => one.kind === kind).length)}`,
              );
            }}
            onAdded={() => {
              const kind = shown.kind;
              setAdded((now) => ({ ...now, [kind]: Math.max(0, now[kind] - 1) }));
              setChosen(`last:${kind}`);
            }}
          />
        ) : (
          <AttendanceTab lesson={lesson} index={index} students={students} entry={entry} />
        )}
      </div>
    </section>
  );
}

/**
 * A student's name on up to two lines, never broken inside a word (`07`, Names):
 * one line when it fits, the second only where the row is too narrow (owner,
 * 2 December 2026: surname and name were always on two lines).
 */
function StudentName({ student }: { student: JournalStudent }) {
  return (
    <span className="line-clamp-2 min-w-0 font-medium break-normal" data-student-name="true">
      {student.lastName} {student.firstName}
    </span>
  );
}

/** "Saving…", "All saved", "2 not saved · Retry", a refusal or a report, in one reserved line. */
function StatusLine({
  states,
  onRetry,
  message,
}: {
  states: readonly (SaveState | undefined)[];
  onRetry: () => void;
  message: string | null;
}) {
  const { t } = useTranslation();
  const failed = states.filter((one) => one === 'failed').length;
  const saving = states.some((one) => one === 'saving');
  const saved = states.some((one) => one === 'saved');
  let content: ReactNode = null;
  let state: string = 'none';
  if (failed > 0) {
    state = 'failed';
    content = (
      <>
        <ErrorIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>{t('journal.lessonMode.status.notSaved', { count: failed })}</span>
        <Button variant="ghost" size="sm" onClick={onRetry}>
          {t('journal.lessonMode.status.retry')}
        </Button>
      </>
    );
  } else if (message !== null) {
    state = 'message';
    content = <span className="truncate">{message}</span>;
  } else if (saving) {
    state = 'saving';
    content = <span>{t('journal.lessonMode.status.saving')}</span>;
  } else if (saved) {
    state = 'saved';
    content = (
      <>
        <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>{t('journal.lessonMode.status.allSaved')}</span>
      </>
    );
  }
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'flex h-11 min-w-0 items-center gap-1.5 overflow-hidden text-sm',
        state === 'failed'
          ? 'text-destructive'
          : state === 'saved'
            ? 'text-success'
            : 'text-muted-foreground',
      )}
      data-lesson-mode-status={state}
    >
      {content}
    </p>
  );
}

/** The attendance tab: "All present", then each student's name and the four words under it. */
function AttendanceTab({
  lesson,
  index,
  students,
  entry,
}: {
  lesson: JournalLesson;
  index: number;
  students: readonly JournalStudent[];
  entry: AttendanceEntry;
}) {
  const { t } = useTranslation();
  const ahead = !lesson.held && lesson.cancelled === null;
  return (
    <>
      <StatusLine
        states={students.map((one) => entry.stateOf(lesson.id, one.id))}
        onRetry={() => {
          for (const one of students) {
            if (entry.stateOf(lesson.id, one.id) === 'failed') entry.retry(lesson.id, one.id);
          }
        }}
        message={null}
      />
      {lesson.canEnter && (
        <Button
          className="max-sm:w-full"
          disabled={entry.busy}
          onClick={() => {
            entry.allPresent(lesson.id);
          }}
        >
          {t('journal.entry.allPresent')}
        </Button>
      )}
      <ul className="grid" data-lesson-mode-list="attendance">
        {students.map((student) => {
          const cell = student.cells[index];
          const name = `${student.lastName} ${student.firstName}`;
          const exempt = cell?.exempt ?? null;
          const marks = lesson.canEnter && cell !== undefined && !cell.closed && exempt === null;
          return (
            <li
              key={student.id}
              className="grid gap-2 border-b py-3 last:border-b-0"
              data-student={student.id}
            >
              <StudentName student={student} />
              {exempt !== null ? (
                // `07`: "An exempt student shows the kind of exemption and no buttons."
                <p className="text-sm text-muted-foreground" data-lesson-mode-exempt={exempt}>
                  {t(`journal.lessonMode.exempt.${exempt}`)}
                </p>
              ) : marks ? (
                <MarkButtons
                  lesson={lesson}
                  index={index}
                  student={student}
                  name={name}
                  entry={entry}
                />
              ) : (
                <p
                  className="text-sm text-muted-foreground"
                  aria-label={t('journal.grid.attendance')}
                >
                  {cell === undefined || cell.closed
                    ? ahead
                      ? '—'
                      : t('journal.grid.closed')
                    : cell.mark === null
                      ? '—'
                      : t(`journal.lessonMode.marks.${markWord(cell.mark)}`)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const markWord = (mark: number) => WORDS.find((one) => one.mark === mark)?.word ?? 'present';

/** The four words of one student, on the accent track; the chosen one in its tint. */
function MarkButtons({
  lesson,
  index,
  student,
  name,
  entry,
}: {
  lesson: JournalLesson;
  index: number;
  student: JournalStudent;
  name: string;
  entry: AttendanceEntry;
}) {
  const { t } = useTranslation();
  const cell = student.cells[index];
  const state = entry.stateOf(lesson.id, student.id);
  // A cell being saved waits for its answer and the read after it; the other students stay
  // free (owner, 20 November 2026: marks tapped one after another were lost).
  const waiting = entry.bulk || entry.waiting(lesson.id, student.id);
  return (
    <div
      role="group"
      aria-label={t('journal.lessonMode.attendanceOf', { name })}
      className="grid grid-cols-4 gap-1 rounded-lg bg-accent p-1"
      data-lesson-mode-marks="true"
    >
      {WORDS.map(({ mark, word }) => {
        const on = cell?.mark === mark;
        return (
          <button
            key={mark}
            type="button"
            aria-pressed={on}
            data-mark={mark}
            disabled={waiting}
            className={cn(
              'relative flex min-h-8 min-w-0 items-center justify-center rounded-md px-1 text-sm font-semibold disabled:cursor-wait max-sm:min-h-11',
              QUICK,
              FOCUS_RING,
              on ? CHOSEN_TINT[mark] : 'bg-card text-muted-foreground',
            )}
            onClick={() => {
              // `07`, Saving: "not saved (tap to try again)" (plan decision 9a).
              if (on && state === 'failed') {
                entry.retry(lesson.id, student.id);
                return;
              }
              entry.mark(lesson.id, student, on ? null : mark);
            }}
          >
            <span className="min-w-0 text-center">{t(`journal.lessonMode.marks.${word}`)}</span>
            {/* The sign of the chosen word, in a corner that is always there. */}
            <span className="absolute top-0.5 right-0.5 size-3.5">
              {on && <SaveMark state={state} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The topic of the lesson (`07`, Lesson mode, Topic): a field ready to type, saved when it is
 * left or on Enter, while the reader may enter the lesson (the card's rule, `canEnterWorks`);
 * otherwise its text, with "Ask to edit this lesson" where the reader may ask for an unlock.
 */
function TopicField({
  lesson,
  codesOn,
  edits,
}: {
  lesson: JournalLesson;
  codesOn: boolean;
  edits: LessonEdits;
}) {
  const { t } = useTranslation();
  const stored = lesson.topic ?? '';
  const storedCode = lesson.topicCode ?? '';
  const [typed, setTyped] = useState(stored);
  const [typedCode, setTypedCode] = useState(storedCode);
  const [state, setState] = useState<SaveState | undefined>(undefined);
  if (!lesson.canEnterWorks) {
    return (
      <div className="grid gap-1 text-sm" data-lesson-plan-top="true">
        <p>
          <span className="font-semibold">{t('journal.card.topic')}</span>{' '}
          <span data-lesson-mode-topic="true">
            {stored === ''
              ? t('journal.works.noPlan')
              : codesOn && storedCode !== ''
                ? `${storedCode} ${stored}`
                : stored}
          </span>
        </p>
        {lesson.lock.canRequest && <AskToEdit lesson={lesson} />}
      </div>
    );
  }
  const send = () => {
    const topic = typed.trim();
    const code = typedCode.trim();
    const changed = topic !== stored.trim() || (codesOn && code !== storedCode);
    if (!changed || topic.length > PLAN_TOPIC_MAX_LENGTH) return;
    setState('saving');
    void (
      codesOn ? edits.topic(lesson, topic, code === '' ? null : code) : edits.topic(lesson, topic)
    ).then((took) => {
      setState(took ? 'saved' : 'failed');
    });
  };
  return (
    <div className="grid gap-2" data-lesson-plan-top="true">
      {codesOn && (
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t('plans.codes.topicCode')}</span>
          <input
            className={FIELD}
            value={typedCode}
            autoComplete="off"
            onChange={(event) => {
              setTypedCode(event.target.value);
            }}
            onBlur={send}
          />
        </label>
      )}
      <label className="grid gap-1 text-sm">
        <span className="font-semibold">{t('journal.card.topic')}</span>
        <span className="relative">
          <input
            className={cn(FIELD, 'pr-7')}
            value={typed}
            maxLength={PLAN_TOPIC_MAX_LENGTH}
            autoComplete="off"
            enterKeyHint="done"
            data-lesson-mode-topic-field="true"
            data-save-state={state}
            onClick={() => {
              // `07`, Saving: "not saved (tap to try again)".
              if (state === 'failed') send();
            }}
            onChange={(event) => {
              setTyped(event.target.value);
              setState(undefined);
            }}
            onBlur={send}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
          />
          <span className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2">
            <SaveMark state={state} />
          </span>
        </span>
      </label>
    </div>
  );
}

/** "Ask to edit this lesson": the unlock request of the edit period (plan decision 1). */
function AskToEdit({ lesson }: { lesson: JournalLesson }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const drafts = useDrafts();
  const [asking, setAsking] = useState(false);
  const label = t('journal.locks.lesson', {
    date: schoolDateText(lesson.date, i18n.language, false),
  });
  return (
    <>
      <Button
        variant="secondary"
        className="justify-self-start max-sm:w-full"
        data-lesson-mode-ask="true"
        onClick={() => {
          setAsking(true);
        }}
      >
        {t('journal.card.askToEdit')}
      </Button>
      {asking && (
        <ReasonDialog
          title={t('journal.locks.requestTitle', { what: label })}
          label={t('journal.locks.reason')}
          action={t('journal.locks.send')}
          schema={unlockCreateSchema}
          draft={drafts.draftOf(`request:${lesson.id}`)}
          onTyped={(text) => {
            drafts.keep(`request:${lesson.id}`, text);
          }}
          send={async (reason) => {
            await requestLessonUnlock(lesson.id, reason);
            await invalidateUnlocks(queryClient);
          }}
          onSent={() => {
            drafts.drop(`request:${lesson.id}`);
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      )}
    </>
  );
}

/**
 * A work's tab (`07`, Lesson mode): its title (typing one in an empty tab adds the work, plan
 * decision 4), its total (the last one offered, decision 6), "+" and the "⋯" menu, then a number
 * box per student and "Mark the rest not graded".
 */
function WorkTab({
  grid,
  lesson,
  index,
  tab,
  name,
  students,
  works,
  edits,
  canAdd,
  onAdd,
  onAdded,
}: {
  grid: JournalGrid;
  lesson: JournalLesson;
  index: number;
  tab: Extract<Tab, { kind: Kind }>;
  name: string;
  students: readonly JournalStudent[];
  works: WorksEntry;
  edits: LessonEdits;
  canAdd: boolean;
  onAdd: () => void;
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const workLabel = useWorkLabel();
  const work = tab.work;
  const edit = lesson.canEnterWorks;
  const [message, setMessage] = useState<string | null>(null);
  const ahead = !lesson.held && lesson.cancelled === null;
  const total = work?.total ?? null;
  // Task 11.43: Delete for a work made in the journal while nobody has an entry in it, "not held"
  // for a work of the plan (`removalOf`; the server refuses the other one).
  const removal =
    work === null
      ? null
      : removalOf(
          lesson,
          work,
          tab.work === null ? 0 : students.filter((one) => entered(one, index, tab.at)).length,
        );
  const rows = students.map((student) => {
    const cell = student.cells[index];
    const enters =
      work !== null &&
      cell !== undefined &&
      !cell.closed &&
      cell.exempt === null &&
      (edit || cell.open);
    // Task 11.43 (0208): no classwork number or "-" for a student marked absent or skipped; one
    // stored before 2 December stays in its box so that it can be cleared (the server takes only
    // its clearing there, review correction 2).
    const closedFor =
      tab.work !== null &&
      tab.kind === 'classwork' &&
      cell !== undefined &&
      classworkClosedFor(cell.mark) &&
      !(cell.works[tab.at]?.onAbsent ?? false);
    return { student, cell, enters: enters && !closedFor, closedFor };
  });
  return (
    <>
      {/* `07`, Saving: "one line at the top of the tab". */}
      <StatusLine
        states={work === null ? [] : students.map((one) => works.stateOf(lesson.id, one.id, work))}
        onRetry={() => {
          if (work === null) return;
          for (const one of students) {
            if (works.stateOf(lesson.id, one.id, work) === 'failed') {
              works.retry(lesson.id, one.id, work);
            }
          }
        }}
        // A refusal of the tab's own edits is named here: the page's alert is below the lesson.
        message={message ?? (edits.failure === null ? null : failureText(t, edits.failure))}
      />
      {edit ? (
        <WorkFields
          key={work === null ? tab.key : `${workKey(work)}|${work.title ?? ''}|${work.code ?? ''}`}
          grid={grid}
          lesson={lesson}
          tab={tab}
          edits={edits}
          onAdded={onAdded}
        />
      ) : (
        <p className="text-sm" data-lesson-mode-work-title="true">
          {work === null ? (
            t(`journal.lessonMode.none.${tab.kind}`)
          ) : (
            <>
              <span className="font-semibold">{workLabel(tab.kind, name)}</span>{' '}
              <span className="text-muted-foreground">
                {total === null ? t('journal.grid.totalUnset') : t('journal.grid.total', { total })}
              </span>
            </>
          )}
        </p>
      )}
      {edit && work !== null && (
        <div className="flex items-center gap-2">
          {canAdd && (
            <Button
              variant="secondary"
              size="icon"
              aria-label={t(`journal.lessonMode.add.${tab.kind}`)}
              title={t(`journal.lessonMode.add.${tab.kind}`)}
              data-lesson-mode-add={tab.kind}
              onClick={onAdd}
            >
              <AddIcon aria-hidden="true" />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('journal.lessonMode.more', { name })}
                  title={t('journal.lessonMode.more', { name })}
                  data-lesson-mode-more="true"
                />
              }
            >
              <MoreHorizIcon aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              {removal === 'notHeld' && (
                <DropdownMenuItem
                  data-lesson-mode-not-held="true"
                  onClick={() => {
                    edits.notHeld(lesson, work);
                  }}
                >
                  {t('journal.lessonMode.notHeld')}
                </DropdownMenuItem>
              )}
              {removal === 'delete' && (
                <DropdownMenuItem
                  variant="destructive"
                  data-lesson-mode-delete="true"
                  onClick={() => {
                    edits.remove(lesson, work);
                  }}
                >
                  {t('journal.lessonMode.deleteWork')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {work !== null && (
        <ul className="grid" data-lesson-mode-list={workKey(work)}>
          {rows.map(({ student, cell, enters, closedFor }) => (
            <li
              key={student.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b py-2 last:border-b-0"
              data-student={student.id}
            >
              <StudentName student={student} />
              {closedFor && cell !== undefined ? (
                <span
                  className="flex w-44 items-center text-sm text-muted-foreground"
                  aria-label={t('journal.works.classworkClosed', {
                    mark: t(`journal.lessonMode.marks.${markWord(cell.mark ?? 0)}`),
                  })}
                  data-classwork-closed="true"
                >
                  {t(`journal.lessonMode.marks.${markWord(cell.mark ?? 0)}`)}
                </span>
              ) : enters ? (
                <LessonModeScore
                  lesson={lesson}
                  index={index}
                  work={work}
                  workIndex={tab.at}
                  student={student}
                  name={name}
                  works={works}
                  onRefused={(refusal: NumberRefusal | null) => {
                    setMessage(refusal === null ? null : refusalText(t, refusal));
                  }}
                />
              ) : (
                <span
                  className="flex w-44 items-center text-sm text-muted-foreground"
                  aria-label={workLabel(tab.kind, name)}
                >
                  {cell === undefined || cell.closed
                    ? ahead
                      ? '—'
                      : t('journal.grid.closed')
                    : cell.exempt !== null
                      ? t(`journal.lessonMode.exempt.${cell.exempt}`)
                      : (cell.works[tab.at]?.notGraded ?? false)
                        ? t('journal.notGraded.sign')
                        : (cell.works[tab.at]?.score ?? '—')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {edit && work !== null && work.id !== null && total !== null && (
        <Button
          variant="secondary"
          className="justify-self-start max-sm:w-full"
          disabled={edits.busy}
          data-lesson-mode-rest="true"
          onClick={() => {
            setMessage(null);
            void edits.notGraded(lesson, work).then((answer) => {
              if (answer === null) return;
              // `edge/journal`: "fill only the cells that are empty … and report the ones they skipped".
              setMessage(
                answer.skipped > 0
                  ? t('journal.lessonMode.rest.skipped', { count: answer.skipped })
                  : t('journal.lessonMode.rest.filled', { count: answer.filled }),
              );
            });
          }}
        >
          {t('journal.lessonMode.rest.action')}
        </Button>
      )}
    </>
  );
}

/** The title (and code) and the total of a work, or the title that adds it in an empty tab. */
function WorkFields({
  grid,
  lesson,
  tab,
  edits,
  onAdded,
}: {
  grid: JournalGrid;
  lesson: JournalLesson;
  tab: Extract<Tab, { kind: Kind }>;
  edits: LessonEdits;
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const work = tab.work;
  const codesOn = grid.journal.codesOn;
  const storedTitle = work?.title ?? '';
  const storedCode = work?.code ?? '';
  const [title, setTitle] = useState(storedTitle);
  const [code, setCode] = useState(storedCode);
  const [titleState, setTitleState] = useState<SaveState | undefined>(undefined);
  const [tried, setTried] = useState(false);
  const length = workTitleLength(title.trim());
  const problem =
    length === 0 && tried
      ? t('journal.works.titleRequired')
      : length > WORK_TITLE_MAX
        ? t('journal.works.titleTooLong', { max: WORK_TITLE_MAX })
        : undefined;
  // A work the card cannot rename (a hand-added one with no row yet) keeps its title.
  const renamable =
    work === null || work.planWorkId !== null || (work.unplanned && work.id !== null);
  const sendTitle = () => {
    const text = title.trim();
    const typedCode = code.trim();
    const codeChanged = codesOn && typedCode !== storedCode;
    if (text === '') {
      // An untouched or emptied tab adds nothing; a work keeps its title (plan decision 4).
      if (work !== null) setTitle(storedTitle);
      setTried(work === null && title !== '');
      return;
    }
    if (workTitleLength(text) > WORK_TITLE_MAX) return;
    if (work !== null && text === storedTitle && !codeChanged) return;
    const codeSent = codesOn ? (typedCode === '' ? null : typedCode) : undefined;
    setTitleState('saving');
    const call =
      work === null
        ? edits.add(lesson, tab.kind, text, codeSent)
        : edits.rename(lesson, work, text, codeSent);
    void call.then((took) => {
      setTitleState(took ? 'saved' : 'failed');
      if (took && work === null) onAdded();
    });
  };
  const titleLabel = t(`journal.works.${tab.kind}Title`);
  const titleRequired = requiredOf(planWorkRenameSchema, { title }, 'title', {
    read: (values) => ({ title: values.title, baseTitle: storedTitle }),
  });
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="grid gap-2">
        {codesOn && renamable && (
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">{t('plans.codes.code')}</span>
            <input
              className={FIELD}
              value={code}
              autoComplete="off"
              onChange={(event) => {
                setCode(event.target.value);
              }}
              onBlur={() => {
                if (work !== null) sendTitle();
              }}
            />
          </label>
        )}
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">
            {titleLabel}
            {titleRequired && (
              <>
                {' '}
                <RequiredMark />
              </>
            )}
          </span>
          <span className="relative">
            <input
              className={cn(FIELD, 'pr-7')}
              value={title}
              autoComplete="off"
              enterKeyHint="done"
              // The title of a work, required (task 11.18, from `planWorkRenameSchema`).
              aria-required={titleRequired}
              aria-invalid={problem === undefined ? undefined : true}
              readOnly={!renamable}
              data-lesson-mode-title={tab.kind}
              data-save-state={titleState}
              onClick={() => {
                // `07`, Saving: "not saved (tap to try again)".
                if (titleState === 'failed') sendTitle();
              }}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleState(undefined);
              }}
              onBlur={sendTitle}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
            />
            <span className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2">
              <SaveMark state={titleState} />
            </span>
          </span>
          {/* The message's line is always there, so a refusal moves nothing (`07`, Saving). */}
          <span className="min-h-4 text-xs text-destructive">{problem}</span>
        </label>
      </div>
      <TotalField
        key={`${work === null ? tab.key : workKey(work)}|${String(work?.total ?? '')}`}
        lesson={lesson}
        work={work}
        lastTotal={grid.lastTotal}
        edits={edits}
      />
    </div>
  );
}

/**
 * The total of a work (`07`, The total): typed and saved when the field is left or on Enter;
 * the journal's last total is offered in the empty field and saved only when it is taken (plan
 * decision 6). Switched off until the work exists.
 */
function TotalField({
  lesson,
  work,
  lastTotal,
  edits,
}: {
  lesson: JournalLesson;
  work: JournalWork | null;
  lastTotal: number | null;
  edits: LessonEdits;
}) {
  const { t } = useTranslation();
  const stored = work?.total ?? null;
  const [typed, setTyped] = useState(stored === null ? '' : String(stored));
  const touched = useRef(false);
  const read = readWorkAmount(typed, WORK_TOTAL_MIN, WORK_TOTAL_MAX);
  const offered = stored === null && lastTotal !== null ? lastTotal : null;
  const send = () => {
    if (work === null) return;
    // The offered total is taken by Enter, or by leaving the field after focusing it.
    if (typed.trim() === '') {
      if (offered !== null && touched.current) edits.total(lesson, work, offered);
      return;
    }
    if (read.kind !== 'value' || read.value === null || read.value === stored) return;
    edits.total(lesson, work, read.value);
  };
  useEffect(() => {
    touched.current = false;
  }, [stored]);
  return (
    <label className="grid gap-1 text-sm sm:w-32">
      <span className="font-semibold">{t('journal.lessonMode.total')}</span>
      <input
        className={cn(FIELD, 'text-center tabular-nums')}
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        value={typed}
        placeholder={offered === null ? undefined : String(offered)}
        disabled={work === null || edits.busy}
        aria-invalid={read.kind === 'refused' ? true : undefined}
        data-lesson-mode-total="true"
        onFocus={() => {
          touched.current = true;
        }}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onBlur={send}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
      />
      <span className="min-h-4 text-xs text-destructive">
        {read.kind === 'refused'
          ? refusalText(t, { reason: read.reason, min: WORK_TOTAL_MIN, max: WORK_TOTAL_MAX })
          : null}
      </span>
    </label>
  );
}
