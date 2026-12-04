import {
  WORK_TITLE_MAX,
  WORK_TOTAL_MAX,
  WORK_TOTAL_MIN,
  planWorkRenameSchema,
  timeText,
  workTitleLength,
  classworkClosedFor,
  type AttendanceMark,
  type JournalGrid,
  type JournalLesson,
  type JournalStudent,
  type JournalWork,
} from '@sodiq/shared';
import { cn } from 'cn';
import type { CommentCell, CommentsInput } from './comment-dialog';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RequiredMark } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import {
  AddCommentIcon,
  AddIcon,
  ChatIcon,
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
import { Select } from '@/components/ui/select';
import { schoolDateText, weekdayName } from '@/lib/dates';
import type { AttendanceEntry } from './attendance-entry';
import type { SaveState } from './cell-saves';
import { weekdayOf } from './journal-grid';
import { LessonModeScore, SaveMark } from './lesson-mode-score';
import { TopicField } from './lesson-mode-topic';
import { removalOf } from './made-in-journal';
import { StudentPhotoCell } from './student-photo';
import { readWorkAmount, refusalText, type NumberRefusal } from './work-amount';
import { useWorkLabel } from './work-kind-tag';
import { useWorkName, workKey, type LessonEdits, type WorksEntry } from './works-entry';
import { failureText } from '@/api/failure-text';

/**
 * Lesson mode (task 11.38; `07`, Entering data, Lesson mode, as the owner's spec change of
 * 2 December 2026 wrote it; proposal §1): one lesson at a time, on a phone and by the switch on a
 * wider screen. The lesson's head with the lessons before and after a tap away; the topic as a
 * field under the rules of the lesson card (`lesson-mode-topic.tsx`, saved while typing since task
 * 11.44); three tabs always shown, attendance, classwork and homework, each with the students
 * marked out of the students to mark, sharing the width of a phone (task 11.44: the name on one
 * line, the counter under it, never a sideways scroll); the works of a kind chosen inside its tab;
 * a work made by typing its title, "+" for another; each student with their number and photo; the
 * four attendance words; a sign inside each box and one status line per tab, in space that is
 * always there.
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

/** Up to this many works of a kind side by side; more are chosen from a list (plan decision 11). */
const SIDE_BY_SIDE_MAX = 4;

type Kind = JournalWork['kind'];

const KINDS: readonly Kind[] = ['classwork', 'homework'];

/** A work of a kind: one of the lesson, or an empty one that adds a work when its title is typed. */
type Tab =
  | { key: string; kind: Kind; work: JournalWork; at: number; number: number }
  | { key: string; kind: Kind; work: null; number: number };

/**
 * Whether a student has a row in lesson mode at the lesson: expected in it, exempt, or with an
 * entry. Expected, not an open cell: before the lesson starts every cell is closed, and the
 * expected students keep their rows, read only (a lesson opened before 08:00 showed no one).
 */
const expectedAt = (student: JournalStudent, index: number) => {
  const cell = student.cells[index];
  if (cell === undefined) return false;
  return (
    cell.expected ||
    cell.exempt !== null ||
    cell.mark !== null ||
    cell.works.some((one) => one.score !== null || one.notGraded)
  );
};

/**
 * The students the counters count: expected in the lesson, not exempt (`07`: "exempt students are
 * not counted"). Before the lesson starts they are the rows shown, so the counter reads 0/22, not 0/0.
 */
const toMark = (student: JournalStudent, index: number) => {
  const cell = student.cells[index];
  return cell !== undefined && cell.expected && cell.exempt === null;
};

/** A number or "not graded" in a work's cell. */
const entered = (student: JournalStudent, index: number, at: number) => {
  const typed = student.cells[index]?.works[at];
  return typed !== undefined && (typed.score !== null || typed.notGraded);
};

/** Whether a work waits for a student to mark (`waitedForWork` of the server, task 11.43). */
const waitsFor = (student: JournalStudent, index: number, at: number, kind: Kind) => {
  const mark = student.cells[index]?.mark;
  return kind === 'homework' || mark === 1 || mark === 2 || entered(student, index, at);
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
  const waited = marked.filter((one) => waitsFor(one, index, at, kind));
  return { done: waited.filter((one) => entered(one, index, at)).length, of: waited.length };
}

/**
 * The counter of a kind's tab (task 11.44, plan decision 2): with no work or one work, that work's
 * counter (`tabCount`); with several, the students waited for by any work of the kind, done once
 * each work of the kind that waits for them has their number or "-" (`07`: "the number of students
 * marked out of the students to mark").
 */
export function kindCount(
  students: readonly JournalStudent[],
  index: number,
  ats: readonly number[],
  kind: Kind,
): { done: number; of: number } {
  if (ats.length <= 1) return tabCount(students, index, ats[0] ?? -1, kind);
  const marked = students.filter((one) => toMark(one, index));
  const waited = marked.filter((one) => ats.some((at) => waitsFor(one, index, at, kind)));
  return {
    done: waited.filter((one) =>
      ats.every((at) => !waitsFor(one, index, at, kind) || entered(one, index, at)),
    ).length,
    of: waited.length,
  };
}

export function LessonMode({
  grid,
  lesson: first,
  students: all,
  entry,
  works,
  edits,
  comments,
  onShown,
}: {
  grid: JournalGrid;
  lesson: JournalLesson | null;
  students: readonly JournalStudent[];
  entry: AttendanceEntry;
  works: WorksEntry;
  edits: LessonEdits;
  /** The comments of the journal and their window (owner, 4 December 2026: comments on a phone). */
  comments?: CommentsInput;
  /** Task 11.47: the lesson shown, for the Tutor line of its date under the journal's title. */
  onShown?: (lessonId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const workName = useWorkName();
  // The lesson shown: the nearest to the date at first, then the one the arrows move to.
  const [lessonId, setLessonId] = useState(first?.id ?? null);
  const [chosen, setChosen] = useState<'attendance' | Kind>('attendance');
  // The work chosen inside each kind's tab, kept while the lesson is shown; "last" names the
  // newest work of the kind, just added through an empty work's title.
  const [workOf, setWorkOf] = useState<Readonly<Record<Kind, string | null>>>({
    classwork: null,
    homework: null,
  });
  // The empty works "+" added, per kind, until their title is typed (plan decision 5 of 11.38).
  const [added, setAdded] = useState<Readonly<Record<Kind, number>>>({
    classwork: 0,
    homework: 0,
  });
  const lesson = grid.lessons.find((one) => one.id === lessonId) ?? first;
  const shownId = lesson?.id ?? null;
  useEffect(() => {
    onShown?.(shownId);
  }, [onShown, shownId]);
  if (lesson === null) {
    return (
      <div className={PANEL}>
        <EmptyState text={t('journal.page.noLessons')} />
      </div>
    );
  }
  const index = grid.lessons.indexOf(lesson);
  // Only the students expected in the lesson (`07`, Exemptions: "the teacher works only with the
  // students who are expected in the lesson"): a student who left, moved or joined later is not
  // expected here (`expected` of the cell, not `closed`, which every cell is until the lesson
  // starts) and has no row, as the grid folds them away (owner, 4 December 2026: every
  // student who left showed "Closed" on a phone). An exempt student keeps their row with the kind
  // (`07`, Lesson mode), and so does a closed cell that holds an entry, stored or still on the
  // device (being sent or not saved): its row keeps it in the status line and its retry
  // (`.claude/rules/journal.md`: unsent entries are never dropped silently).
  const unsent = (state: string | undefined) => state !== undefined && state !== 'saved';
  const students = all.filter(
    (one) =>
      expectedAt(one, index) ||
      unsent(entry.stateOf(lesson.id, one.id)) ||
      lesson.works.some((work) => unsent(works.stateOf(lesson.id, one.id, work))),
  );
  const before = grid.lessons[index - 1];
  const after = grid.lessons[index + 1];
  const moveTo = (other: JournalLesson) => {
    setLessonId(other.id);
    setChosen('attendance');
    setWorkOf({ classwork: null, homework: null });
    setAdded({ classwork: 0, homework: 0 });
  };
  const today = lesson.date === grid.today;
  const status = lesson.status === null ? null : t(`journal.lessonStatus.${lesson.status}`);
  // An attendance-only journal has no marks (`05`) and no plan (`09`): attendance only (9b).
  const graded = !grid.journal.attendanceOnly;
  const edit = lesson.canEnterWorks;

  const worksOf = (kind: Kind): Tab[] => {
    const own = lesson.works.flatMap((work, at) => (work.kind === kind ? [{ work, at }] : []));
    const real: Tab[] = own.map(({ work, at }, place) => ({
      key: `work:${workKey(work)}`,
      kind,
      work,
      at,
      number: place + 1,
    }));
    // A kind with no work keeps one empty work; "+" adds more while the reader enters works.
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
  const kinds = graded ? KINDS : [];
  // A work that went (not held, deleted, another lesson) falls back to the kind's first work.
  const shownOf = (kind: Kind): Tab | undefined => {
    const list = worksOf(kind);
    const wanted = workOf[kind];
    const found =
      wanted === 'last'
        ? [...list].reverse().find((one) => one.work !== null)
        : list.find((one) => one.key === wanted);
    return found ?? list[0];
  };
  const tab = chosen === 'attendance' || !graded ? null : (shownOf(chosen) ?? null);

  const kindName = (kind: 'attendance' | Kind) => t(`journal.lessonMode.tabs.${kind}`);
  const countOfKind = (kind: Kind) =>
    kindCount(
      students,
      index,
      worksOf(kind).flatMap((one) => (one.work === null ? [] : [one.at])),
      kind,
    );
  const countOfWork = (one: Tab) =>
    tabCount(students, index, one.work === null ? -1 : one.at, one.kind);
  const workTitle = (one: Tab) =>
    one.work === null ? t(`journal.lessonMode.works.new.${one.kind}`) : workName(one.work);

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
          // A new lesson starts the field again; a topic read later is taken in by the field
          // itself, so a save while typing never takes the field away (task 11.44).
          key={lesson.id}
          lesson={lesson}
          codesOn={grid.journal.codesOn}
          edits={edits}
        />
      )}
      {/* Three tabs, always shown, each with its counter under its name, sharing the width
          (`07`, Lesson mode; task 11.44: no sideways scroll at 375 px). */}
      <div
        role="tablist"
        aria-label={t('journal.lessonMode.tabs.label')}
        className={cn(
          'grid gap-1 rounded-lg bg-accent p-1',
          kinds.length === 0 ? 'grid-cols-1' : 'grid-cols-3',
        )}
        data-lesson-mode-tabs="true"
      >
        {(['attendance', ...kinds] as const).map((kind) => {
          const count = kind === 'attendance' ? tabCount(students, index, null) : countOfKind(kind);
          const selected = kind === (tab === null ? 'attendance' : chosen);
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              id={`lesson-tab-${kind}`}
              aria-selected={selected}
              aria-controls="lesson-mode-panel"
              data-lesson-mode-tab={kind}
              className={cn(
                // The segmented control of `docs/design-system.md`: the chosen item white with
                // navy text on the accent track; two lines, 44 high at least at phone width.
                'grid min-h-11 min-w-0 content-center justify-items-center rounded-md px-1 py-1 text-sm font-semibold',
                QUICK,
                FOCUS_RING,
                selected ? 'bg-card text-foreground' : 'text-muted-foreground hover:bg-card/60',
              )}
              onClick={() => {
                setChosen(kind);
              }}
            >
              <span className="max-w-full truncate" data-lesson-mode-tab-name="true">
                {kindName(kind)}
              </span>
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
        aria-labelledby={`lesson-tab-${tab === null ? 'attendance' : chosen}`}
        className="grid gap-3"
      >
        {tab !== null ? (
          <WorkTab
            // A field of its own for each work: what is typed stays with its work.
            key={tab.key}
            grid={grid}
            lesson={lesson}
            index={index}
            tab={tab}
            name={tab.work === null ? kindName(tab.kind) : workName(tab.work)}
            students={students}
            works={works}
            edits={edits}
            comments={comments}
            chooser={
              worksOf(tab.kind).length > 1 ? (
                <WorkChooser
                  kind={tab.kind}
                  options={worksOf(tab.kind).map((one) => ({
                    key: one.key,
                    title: workTitle(one),
                    count: countOfWork(one),
                  }))}
                  value={tab.key}
                  onChange={(key) => {
                    const kind = tab.kind;
                    setWorkOf((now) => ({ ...now, [kind]: key }));
                  }}
                />
              ) : null
            }
            canAdd={
              edit &&
              tab.work !== null &&
              worksOf(tab.kind).every((one) => one.work !== null) &&
              lesson.works.filter((one) => one.kind === tab.kind).length < KIND_MAX
            }
            onAdd={() => {
              const kind = tab.kind;
              setAdded((now) => ({ ...now, [kind]: now[kind] + 1 }));
              setWorkOf((now) => ({
                ...now,
                [kind]: `new:${kind}:${String(lesson.works.filter((one) => one.kind === kind).length)}`,
              }));
            }}
            onAdded={() => {
              const kind = tab.kind;
              setAdded((now) => ({ ...now, [kind]: Math.max(0, now[kind] - 1) }));
              setWorkOf((now) => ({ ...now, [kind]: 'last' }));
            }}
          />
        ) : (
          <AttendanceTab
            lesson={lesson}
            index={index}
            students={students}
            entry={entry}
            comments={comments}
          />
        )}
      </div>
    </section>
  );
}

/**
 * The works of a kind, chosen inside its tab (task 11.44, plan decisions 1 and 11): two to four
 * side by side, each its title on one line and its own counter under it; five to ten from a list.
 */
function WorkChooser({
  kind,
  options,
  value,
  onChange,
}: {
  kind: Kind;
  options: readonly { key: string; title: string; count: { done: number; of: number } }[];
  value: string;
  onChange: (key: string) => void;
}) {
  const { t } = useTranslation();
  const counter = (count: { done: number; of: number }) =>
    t('journal.lessonMode.tabs.counter', { done: count.done, of: count.of });
  if (options.length > SIDE_BY_SIDE_MAX) {
    return (
      <label className="grid gap-1 text-sm" data-lesson-mode-works={kind}>
        <span className="font-semibold">{t('journal.lessonMode.works.choose')}</span>
        <Select
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          data-lesson-mode-work-select="true"
        >
          {options.map((one) => (
            <option key={one.key} value={one.key}>
              {t('journal.lessonMode.works.option', {
                title: one.title,
                count: counter(one.count),
              })}
            </option>
          ))}
        </Select>
      </label>
    );
  }
  return (
    <div
      role="group"
      aria-label={t('journal.lessonMode.works.label')}
      className={cn(
        'grid gap-1 rounded-lg bg-accent p-1',
        options.length === 2 ? 'grid-cols-2' : options.length === 3 ? 'grid-cols-3' : 'grid-cols-4',
      )}
      data-lesson-mode-works={kind}
    >
      {options.map((one) => {
        const on = one.key === value;
        return (
          <button
            key={one.key}
            type="button"
            aria-pressed={on}
            data-lesson-mode-work-choice={one.key}
            className={cn(
              'grid min-h-11 min-w-0 content-center justify-items-center rounded-md px-1 py-1 text-sm font-semibold',
              QUICK,
              FOCUS_RING,
              on ? 'bg-card text-foreground' : 'text-muted-foreground hover:bg-card/60',
            )}
            onClick={() => {
              onChange(one.key);
            }}
          >
            <span className="max-w-full truncate">{one.title}</span>
            <span className="tabular-nums" data-lesson-mode-count="true">
              {t('journal.lessonMode.works.count', { done: one.count.done, of: one.count.of })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * A student at the start of each row (task 11.44): their number in the main list (`07`, Layout:
 * none for a student who left or moved, an exempt student keeps theirs; the server's, as the grid
 * shows it), their photo, which opens large as in the grid, and their name on up to two lines,
 * never broken inside a word (`07`, Names).
 */
function StudentLead({
  student,
  comment,
}: {
  student: JournalStudent;
  /**
   * The comment of this row's cell, how to open its window, and whether the reader may write it
   * (whoever may enter the mark or number, as the server decides): a row the reader may not enter
   * offers only a comment already written, to read. `also`: the other cells its window shows (the
   * lesson's note beside the mark's comment), which count as written too, as in the grid.
   */
  comment?:
    | { cell: CommentCell; also?: CommentCell[]; comments: CommentsInput; writes: boolean }
    | undefined;
}) {
  const { t } = useTranslation();
  const has =
    comment !== undefined &&
    [comment.cell, ...(comment.also ?? [])].some(
      (one) => (comment.comments.commentOn(one)?.body ?? null) !== null,
    );
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums"
        data-student-number="true"
      >
        {student.number}
      </span>
      <StudentPhotoCell student={student} className="max-sm:-m-1.5 max-sm:p-1.5" />
      <span className="line-clamp-2 min-w-0 font-medium break-normal" data-student-name="true">
        {student.lastName} {student.firstName}
      </span>
      {comment !== undefined && (has || comment.writes) && (
        // The comment of the row's mark or number, at the end of the name's line on every tab:
        // quiet, a muted icon on no fill, so the names and marks lead (owner, 4 December 2026: "a
        // bit eye catching"); a row with a comment shows its icon in the text colour.
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            'ml-auto shrink-0 [&_svg]:size-5',
            has ? 'text-foreground' : 'text-muted-foreground',
          )}
          aria-label={t('journal.lessonMode.comment', {
            name: `${student.lastName} ${student.firstName}`,
          })}
          data-lesson-mode-comment={has ? 'written' : 'none'}
          onClick={() => {
            comment.comments.open(comment.cell);
          }}
        >
          {has ? <ChatIcon /> : <AddCommentIcon />}
        </Button>
      )}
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
  comments,
}: {
  lesson: JournalLesson;
  index: number;
  students: readonly JournalStudent[];
  entry: AttendanceEntry;
  comments: CommentsInput | undefined;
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
              <StudentLead
                student={student}
                comment={
                  // An exempt student has no buttons on the row (`07`, Lesson mode), a comment's included.
                  comments === undefined || exempt !== null
                    ? undefined
                    : {
                        // The attendance mark's comment; its window also shows the lesson's note.
                        cell: { target: 'mark', lessonId: lesson.id, studentId: student.id },
                        // The window shows the lesson's note too: a note alone is a comment written
                        // (the review of pull request #447, finding 1; the grid's mark, task 8.2).
                        also: [{ target: 'note', lessonId: lesson.id, studentId: student.id }],
                        comments,
                        writes: marks,
                      }
                }
              />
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
  comments,
  chooser,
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
  comments: CommentsInput | undefined;
  /** The works of the kind, when it has several (task 11.44). */
  chooser: ReactNode;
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
      {chooser}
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
              // Task 11.44 (plan decision 6): below 640 px the box goes under the name, at the start
              // of the name's column, the same place on every row; from 640 px beside it.
              className="grid gap-2 border-b py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3"
              data-student={student.id}
            >
              <StudentLead
                student={student}
                comment={
                  comments === undefined || work.id === null || (cell?.exempt ?? null) !== null
                    ? undefined
                    : {
                        // The number's comment; a work not stored yet has none (as in the grid).
                        cell: {
                          target: 'work',
                          lessonId: lesson.id,
                          workId: work.id,
                          studentId: student.id,
                        },
                        comments,
                        writes: enters,
                      }
                }
              />
              <span className="flex max-sm:pl-18" data-lesson-mode-box="true">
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
              </span>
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
