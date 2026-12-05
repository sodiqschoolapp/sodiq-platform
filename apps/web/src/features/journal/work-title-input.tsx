import {
  PLAN_CODE_MAX_LENGTH,
  planWorkRenameSchema,
  WORK_TITLE_MAX,
  workTitleLength,
  type JournalLesson,
  type JournalWork,
} from '@sodiq/shared';
import { cn } from 'cn';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { failureText } from '@/api/failure-text';
import { RequiredMark } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { Button } from '@/components/ui/button';
import { FIELD } from '@/components/ui/control';
import { useAutosave, type AutoSaved } from './autosave';
import { SaveMark } from '@/components/save-mark';
import type { LessonEdits } from './works-entry';

/** The title and the code of a work as typed. */
export interface TypedTitle {
  readonly title: string;
  readonly code: string;
}

/**
 * What the field of a work just added takes over from the field that added it: the rest typed
 * meanwhile, saved at once, or `saved` when nothing more was typed (its sign stays "saved").
 */
export type TitleStart = TypedTitle | 'saved';

/** Whether the card can rename a work: a hand-added one with no row yet keeps its title. */
export const titleRenamable = (work: JournalWork | null): boolean =>
  work === null || work.planWorkId !== null || (work.unplanned && work.id !== null);

const textOrNull = (text: string) => (text.trim() === '' ? null : text.trim());

/**
 * The title (and code) of a classwork or a homework, saved while typing (the owner, 5 December
 * 2026: "CW and HW names are not auto saved until user clicks outside the active writing input
 * box"): a moment after the last key, on leaving the field and on Enter (`useAutosave`). With no
 * work yet (`work` `null`) the first save adds the work with its title (`07`, Entering data: "each
 * with a title the teacher types when adding it"); what is typed while it is added is handed to
 * `onAdded` and saved on the new work, never dropped. A title emptied is not sent: leaving the field
 * gives the stored title back.
 */
export function WorkTitleInput({
  lesson,
  kind,
  work,
  codesOn,
  edits,
  start,
  onStarted,
  onAdded,
  autoFocus = false,
}: {
  lesson: JournalLesson;
  kind: JournalWork['kind'];
  work: JournalWork | null;
  codesOn: boolean;
  edits: Pick<LessonEdits, 'title'>;
  /** A title typed while the work was added, saved at once; `saved`: nothing more was typed. */
  start?: TitleStart;
  /** Told once the field took `start`. */
  onStarted?: () => void;
  onAdded?: (planWorkId: string, rest: TypedTitle | undefined) => void;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  // Task 11.27: a work added by hand before 7 November takes no code (plan decision 3).
  const withCode = codesOn && (work === null || work.planWorkId !== null);
  const renamable = titleRenamable(work);
  const stored: TypedTitle = { title: work?.title ?? '', code: work?.code ?? '' };
  const same = (a: TypedTitle, b: TypedTitle) =>
    a.title.trim() === b.title.trim() && (!withCode || a.code.trim() === b.code.trim());
  // Once its work is added, this field sends nothing more: the rest goes to the new work.
  const added = useRef(false);
  const latest = useRef<() => TypedTitle>(() => stored);
  const save = async (value: TypedTitle, base: TypedTitle): Promise<AutoSaved> => {
    const answer = await edits.title(lesson, kind, work, {
      title: value.title.trim(),
      baseTitle: base.title.trim(),
      ...(withCode ? { code: textOrNull(value.code), baseCode: textOrNull(base.code) } : {}),
    });
    if (typeof answer === 'object' && 'added' in answer) {
      added.current = true;
      const rest = latest.current();
      onAdded?.(answer.added, same(rest, value) ? undefined : rest);
      return 'saved';
    }
    return answer;
  };
  const auto = useAutosave<TypedTitle>({
    stored,
    same,
    sendable: (value) => {
      const length = workTitleLength(value.title.trim());
      return (
        renamable &&
        !added.current &&
        length > 0 &&
        length <= WORK_TITLE_MAX &&
        [...value.code.trim()].length <= PLAN_CODE_MAX_LENGTH
      );
    },
    save,
    ...(start === undefined ? {} : start === 'saved' ? { startSaved: true } : { start }),
    ...(onStarted === undefined ? {} : { onStarted }),
    label: t(`journal.works.${kind}Title`),
    focus: () => {
      input.current?.focus();
    },
  });
  useEffect(() => {
    latest.current = auto.current;
  });

  const length = workTitleLength(auto.value.title.trim());
  const codeTooLong = [...auto.value.code.trim()].length > PLAN_CODE_MAX_LENGTH;
  const problem =
    length === 0 && work !== null
      ? t('journal.works.titleRequired')
      : length > WORK_TITLE_MAX
        ? t('journal.works.titleTooLong', { max: WORK_TITLE_MAX })
        : codeTooLong
          ? t('plans.codes.tooLong', { max: PLAN_CODE_MAX_LENGTH })
          : null;
  const refusal = auto.refused === null ? null : failureText(t, auto.refused);
  const leave = () => {
    // An emptied title of a work is not sent: the stored one comes back.
    if (work !== null && auto.current().title.trim() === '') {
      auto.type({ ...auto.current(), title: stored.title });
      return;
    }
    auto.flush();
  };
  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.blur();
  };
  const titleRequired = requiredOf(planWorkRenameSchema, { title: auto.value.title }, 'title', {
    read: (values) => ({ title: values.title, baseTitle: stored.title }),
  });
  return (
    <div className="grid gap-2" data-work-title-input={work === null ? 'new' : 'work'}>
      {withCode && (
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t('plans.codes.code')}</span>
          <input
            className={FIELD}
            aria-describedby={`${id}-message`}
            value={auto.value.code}
            autoComplete="off"
            data-lesson-mode-code={kind}
            onChange={(event) => {
              auto.type({ ...auto.current(), code: event.target.value });
            }}
            onBlur={leave}
            onKeyDown={keyDown}
          />
        </label>
      )}
      <div className="grid gap-1 text-sm">
        <span className="flex items-center gap-1">
          <label htmlFor={id} className="font-semibold">
            {t(`journal.works.${kind}Title`)}
          </label>
          {titleRequired && <RequiredMark />}
        </span>
        <span className="relative">
          <input
            ref={input}
            id={id}
            aria-describedby={`${id}-message`}
            className={cn(FIELD, 'pr-7')}
            value={auto.value.title}
            autoComplete="off"
            enterKeyHint="done"
            // A field opened to add a work: the person types at once.
            autoFocus={autoFocus}
            // The title of a work, required (task 11.18, from `planWorkRenameSchema`).
            aria-required={titleRequired}
            aria-invalid={problem === null && refusal === null ? undefined : true}
            readOnly={!renamable}
            data-lesson-mode-title={kind}
            data-save-state={auto.state}
            onClick={() => {
              // `07`, Saving: "not saved (tap to try again)"; a refusal is not sent again.
              if (auto.state === 'failed' && auto.refused === null) auto.retry();
            }}
            onChange={(event) => {
              auto.type({ ...auto.current(), title: event.target.value });
            }}
            onBlur={leave}
            onKeyDown={keyDown}
          />
          <span className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2">
            <SaveMark state={auto.state} />
          </span>
        </span>
        {/* The message's line is always there, so a refusal moves nothing (`07`, Saving). */}
        <span
          id={`${id}-message`}
          className="min-h-4 text-xs text-destructive"
          data-work-title-message="true"
        >
          {problem ??
            refusal ??
            (auto.state === 'failed' ? (
              <>
                {t('journal.lessonMode.topicState.notSaved')}
                {' · '}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  data-work-title-retry="true"
                  onClick={auto.retry}
                >
                  {t('journal.lessonMode.topicState.retry')}
                </Button>
              </>
            ) : null)}
        </span>
      </div>
    </div>
  );
}
