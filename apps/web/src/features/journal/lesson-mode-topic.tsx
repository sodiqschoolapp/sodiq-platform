import { PLAN_TOPIC_MAX_LENGTH, unlockCreateSchema, type JournalLesson } from '@sodiq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from 'cn';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { failureText } from '@/api/failure-text';
import { CheckCircleIcon, ErrorIcon } from '@/components/icons';
import { useUnsentEntry } from '@/components/unsent/unsent-changes';
import { Button } from '@/components/ui/button';
import { FIELD } from '@/components/ui/control';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { schoolDateText } from '@/lib/dates';
import { sessionQuery } from '@/features/auth/session';
import type { SaveState } from './cell-saves';
import { ReasonDialog, useDrafts } from './edit-period';
import { SaveMark } from '@/components/save-mark';
import { invalidateUnlocks, requestLessonUnlock } from './unlocks-api';
import type { LessonEdits, TopicSaved } from './works-entry';

/**
 * The topic of a lesson in lesson mode (`07`, Lesson mode, Topic; task 11.44): a field ready to
 * type, saved a moment after the last key, on leaving the field and on Enter, while the reader may
 * enter the lesson (the card's rule, `canEnterWorks`); otherwise its text, with "Ask to edit this
 * lesson" where the reader may ask for an unlock.
 *
 * Nothing typed is lost (`12`, No lost work; `.claude/rules/journal.md`): the text not yet saved is
 * an entry of the tab's unsent store (the banner, the warning before leaving) and a draft in the
 * tab's `sessionStorage`, put back after a reload and sent on the base it was typed on, so a topic
 * someone else saved meanwhile is asked about, never written over (plan decisions 4, 5 and 9).
 */

/** A save a moment after the last key (plan decision 3). */
export const TOPIC_PAUSE_MS = 800;

/** What the server has, as far as this field knows: what each save names as its base. */
interface Base {
  topic: string;
  code: string;
}

/** A topic typed and not saved, kept in the tab across a reload (plan decision 4). */
export interface TopicDraft {
  topic: string;
  code: string;
  baseTopic: string;
  baseCode: string;
}

/** One draft per account and lesson: another person signing in on the tab never gets it. */
export const topicDraftKey = (login: string, lessonId: string) =>
  `sodiq.topic.${login}.${lessonId}`;

const readDraft = (key: string | null): TopicDraft | null => {
  if (key === null) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === 'object' &&
      value !== null &&
      'topic' in value &&
      'code' in value &&
      'baseTopic' in value &&
      'baseCode' in value &&
      typeof value.topic === 'string' &&
      typeof value.code === 'string' &&
      typeof value.baseTopic === 'string' &&
      typeof value.baseCode === 'string'
    ) {
      return {
        topic: value.topic,
        code: value.code,
        baseTopic: value.baseTopic,
        baseCode: value.baseCode,
      };
    }
    return null;
  } catch {
    return null;
  }
};

const writeDraft = (key: string | null, draft: TopicDraft | null) => {
  if (key === null) return;
  try {
    if (draft === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage switched off (a private window): the unsent store still warns before leaving.
  }
};

const same = (a: string, b: string) => a.trim() === b.trim();

export function TopicField({
  lesson,
  codesOn,
  edits,
}: {
  lesson: JournalLesson;
  codesOn: boolean;
  edits: LessonEdits;
}) {
  const { data: session } = useQuery(sessionQuery);
  const login = session?.login ?? null;
  const key = login === null ? null : topicDraftKey(login, lesson.id);
  if (!lesson.canEnterWorks) {
    return <ReadOnlyTopic lesson={lesson} codesOn={codesOn} draftKey={key} />;
  }
  // The draft is read once the session is known, so the field starts with it.
  if (login === null) return <ReadOnlyTopic lesson={lesson} codesOn={codesOn} draftKey={null} />;
  return <TopicInput lesson={lesson} codesOn={codesOn} edits={edits} draftKey={key} />;
}

function TopicInput({
  lesson,
  codesOn,
  edits,
  draftKey,
}: {
  lesson: JournalLesson;
  codesOn: boolean;
  edits: LessonEdits;
  draftKey: string | null;
}) {
  const { t } = useTranslation();
  const stored: Base = { topic: lesson.topic ?? '', code: lesson.topicCode ?? '' };
  const [start] = useState(() => {
    const draft = readDraft(draftKey);
    if (draft !== null && (!same(draft.topic, stored.topic) || !same(draft.code, stored.code))) {
      return {
        typed: { topic: draft.topic, code: draft.code },
        base: { topic: draft.baseTopic, code: draft.baseCode },
        restored: true,
      };
    }
    // A draft the server already holds is done with.
    if (draft !== null) writeDraft(draftKey, null);
    return { typed: stored, base: stored, restored: false };
  });
  const [typed, setTyped] = useState<Base>(start.typed);
  const [state, setState] = useState<SaveState | undefined>(undefined);
  const [changed, setChanged] = useState(false);
  // A refusal about the value or the lesson, said under the field; the text stays (finding 1).
  const [refused, setRefused] = useState<unknown>(null);
  // The value the server refused: sent again only after a change (review of the code, finding 1).
  const refusedValue = useRef<Base | null>(null);
  const [asking, setAsking] = useState(false);
  const base = useRef<Base>(start.base);
  // The base as drawn: whether the field holds something unsent.
  const [baseShown, setBaseShown] = useState<Base>(start.base);
  const setBase = (next: Base) => {
    base.current = next;
    setBaseShown(next);
  };
  const latest = useRef<Base>(start.typed);
  const flight = useRef<Promise<TopicSaved> | null>(null);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const unsentOf = (now: Base) =>
    !same(now.topic, base.current.topic) || (codesOn && now.code.trim() !== base.current.code);
  const unsent =
    !same(typed.topic, baseShown.topic) || (codesOn && typed.code.trim() !== baseShown.code);

  const stopTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const send = (): void => {
    stopTimer();
    if (flight.current !== null) {
      // One save at a time: the keys typed meanwhile go in one more save after its answer.
      again.current = true;
      return;
    }
    const now = latest.current;
    if (!unsentOf(now)) return;
    const shown = refusedValue.current;
    if (shown !== null && same(shown.topic, now.topic) && same(shown.code, now.code)) return;
    const topic = now.topic.trim();
    const code = now.code.trim();
    if (topic.length > PLAN_TOPIC_MAX_LENGTH) return;
    const sentBase = base.current;
    setState('saving');
    const call = edits.topic(lesson, {
      topic,
      baseTopic: sentBase.topic,
      ...(codesOn
        ? { code: code === '' ? null : code, baseCode: sentBase.code === '' ? null : sentBase.code }
        : {}),
    });
    flight.current = call;
    void call.then((answer) => {
      flight.current = null;
      if (answer === 'saved') {
        setBase({ topic, code: codesOn ? code : sentBase.code });
        if (!unsentOf(latest.current)) {
          writeDraft(draftKey, null);
          setState('saved');
        } else {
          writeDraft(draftKey, {
            ...latest.current,
            baseTopic: topic,
            baseCode: base.current.code,
          });
          setState(undefined);
        }
        if (again.current) {
          again.current = false;
          send();
        }
        return;
      }
      again.current = false;
      setState('failed');
      if (typeof answer === 'object') {
        refusedValue.current = { topic, code };
        setRefused(answer.refused);
        return;
      }
      if (answer === 'changed') {
        setChanged(true);
        setAsking(true);
      }
    });
  };
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  // A draft put back after a reload is sent at once, on the base it was typed on.
  useEffect(() => {
    if (start.restored) sendRef.current();
  }, [start.restored]);

  // The field leaving the screen while its pause runs sends the save, never drops it.
  useEffect(
    () => () => {
      if (timer.current !== null) sendRef.current();
    },
    [],
  );

  // A topic read from the server (someone else's, or this field's own save) is shown when the
  // field holds nothing unsent, and becomes the base of the next save (review finding 6).
  useEffect(() => {
    if (flight.current !== null || unsentOf(latest.current)) return;
    if (same(stored.topic, base.current.topic) && stored.code === base.current.code) return;
    setBase(stored);
    latest.current = stored;
    setTyped(stored);
    // Only the stored values decide; `unsentOf` reads refs.
  }, [stored.topic, stored.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useUnsentEntry(
    unsent || state === 'failed'
      ? {
          label: t('journal.lessonMode.topicUnsent'),
          state: state === 'failed' ? 'failed' : 'typed',
          discard: () => {
            // Leaving without saving: nothing more is sent (code review finding 7).
            stopTimer();
            writeDraft(draftKey, null);
            latest.current = base.current;
            setTyped(base.current);
            setState(undefined);
          },
          focus: () => {
            input.current?.focus();
          },
          settled: async () => {
            await flight.current;
          },
        }
      : null,
  );

  const type = (next: Base) => {
    latest.current = next;
    setTyped(next);
    setState(undefined);
    setChanged(false);
    setRefused(null);
    refusedValue.current = null;
    if (unsentOf(next)) {
      writeDraft(draftKey, {
        ...next,
        baseTopic: base.current.topic,
        baseCode: base.current.code,
      });
      stopTimer();
      timer.current = setTimeout(() => {
        timer.current = null;
        sendRef.current();
      }, TOPIC_PAUSE_MS);
    } else {
      writeDraft(draftKey, null);
      stopTimer();
    }
  };

  const retry = () => {
    // A refusal "changed by someone else" asks again; a retry on the old base would loop.
    if (changed) setAsking(true);
    else send();
  };

  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.blur();
  };

  return (
    <div className="grid gap-2" data-lesson-plan-top="true">
      {codesOn && (
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t('plans.codes.topicCode')}</span>
          <input
            className={FIELD}
            value={typed.code}
            autoComplete="off"
            onChange={(event) => {
              type({ ...latest.current, code: event.target.value });
            }}
            onBlur={send}
            onKeyDown={keyDown}
          />
        </label>
      )}
      <label className="grid gap-1 text-sm">
        <span className="font-semibold">{t('journal.card.topic')}</span>
        <span className="relative">
          <input
            ref={input}
            className={cn(FIELD, 'pr-7')}
            value={typed.topic}
            maxLength={PLAN_TOPIC_MAX_LENGTH}
            autoComplete="off"
            enterKeyHint="done"
            data-lesson-mode-topic-field="true"
            data-save-state={state}
            onClick={() => {
              // `07`, Saving: "not saved (tap to try again)"; a refusal is not sent again.
              if (state === 'failed' && refused === null) retry();
            }}
            onChange={(event) => {
              type({ ...latest.current, topic: event.target.value });
            }}
            onBlur={send}
            onKeyDown={keyDown}
          />
          <span className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2">
            <SaveMark state={state} />
          </span>
        </span>
      </label>
      <TopicStateLine
        state={state}
        refusal={refused === null ? null : failureText(t, refused)}
        onRetry={retry}
      />
      {asking && (
        <TopicChangedDialog
          saved={lesson.topic ?? ''}
          typed={typed.topic}
          onSaveMine={() => {
            setAsking(false);
            setChanged(false);
            setBase({ topic: lesson.topic ?? '', code: lesson.topicCode ?? '' });
            writeDraft(draftKey, {
              ...latest.current,
              baseTopic: base.current.topic,
              baseCode: base.current.code,
            });
            send();
          }}
          onKeepSaved={() => {
            setAsking(false);
            setChanged(false);
            const now = { topic: lesson.topic ?? '', code: lesson.topicCode ?? '' };
            setBase(now);
            latest.current = now;
            setTyped(now);
            setState(undefined);
            writeDraft(draftKey, null);
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      )}
    </div>
  );
}

/** "Saving…", "Saved" or "Not saved · tap to try again", on a line that is always there. */
function TopicStateLine({
  state,
  refusal,
  onRetry,
}: {
  state: SaveState | undefined;
  /** The refusal of the server, in place of "tap to try again": the same text would be refused. */
  refusal: string | null;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'flex h-6 min-w-0 items-center gap-1.5 overflow-hidden text-sm max-sm:h-11',
        state === 'failed'
          ? 'text-destructive'
          : state === 'saved'
            ? 'text-success'
            : 'text-muted-foreground',
      )}
      data-lesson-mode-topic-state={state ?? 'none'}
    >
      {state === 'saving' && <span>{t('journal.lessonMode.topicState.saving')}</span>}
      {state === 'saved' && (
        <>
          <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('journal.lessonMode.topicState.saved')}</span>
        </>
      )}
      {state === 'failed' && refusal !== null && (
        <>
          <ErrorIcon className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate" data-lesson-mode-topic-refusal="true">
            {refusal}
          </span>
        </>
      )}
      {state === 'failed' && refusal === null && (
        <>
          <ErrorIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('journal.lessonMode.topicState.notSaved')}</span>
          <span aria-hidden="true">·</span>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            data-lesson-mode-topic-retry="true"
            onClick={onRetry}
          >
            {t('journal.lessonMode.topicState.retry')}
          </Button>
        </>
      )}
    </p>
  );
}

/** Someone else saved another topic: the person chooses, nothing is dropped (plan decision 9). */
function TopicChangedDialog({
  saved,
  typed,
  onSaveMine,
  onKeepSaved,
  onClose,
}: {
  saved: string;
  typed: string;
  onSaveMine: () => void;
  onKeepSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-lesson-mode-topic-changed="true">
        <DialogHeader>
          <DialogTitle>{t('journal.lessonMode.topicChanged.title')}</DialogTitle>
        </DialogHeader>
        <dl className="grid gap-3 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">{t('journal.lessonMode.topicChanged.saved')}</dt>
            <dd className="font-medium break-words" data-topic-saved="true">
              {saved}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">{t('journal.lessonMode.topicChanged.typed')}</dt>
            <dd className="font-medium break-words" data-topic-typed="true">
              {typed}
            </dd>
          </div>
        </dl>
        <DialogFooter>
          <Button variant="ghost" onClick={onKeepSaved}>
            {t('journal.lessonMode.topicChanged.keepSaved')}
          </Button>
          <Button onClick={onSaveMine}>{t('journal.lessonMode.topicChanged.saveMine')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The topic where the reader may not enter it: its text, "Ask to edit this lesson" where offered,
 * and a draft typed before the lesson locked, kept until Discard (plan decision 10).
 */
function ReadOnlyTopic({
  lesson,
  codesOn,
  draftKey,
}: {
  lesson: JournalLesson;
  codesOn: boolean;
  draftKey: string | null;
}) {
  const { t } = useTranslation();
  const stored = lesson.topic ?? '';
  const storedCode = lesson.topicCode ?? '';
  const [draft, setDraft] = useState(() => {
    const found = readDraft(draftKey);
    return found !== null && (!same(found.topic, stored) || !same(found.code, storedCode))
      ? found
      : null;
  });
  useUnsentEntry(
    draft === null
      ? null
      : {
          label: t('journal.lessonMode.topicUnsent'),
          state: 'failed',
          discard: () => {
            writeDraft(draftKey, null);
            setDraft(null);
          },
          focus: () => {
            document.querySelector<HTMLElement>('[data-lesson-mode-topic-draft] button')?.focus();
          },
          settled: () => Promise.resolve(),
        },
  );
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
      {draft !== null && (
        <p
          className="flex min-w-0 items-center gap-2 text-destructive"
          data-lesson-mode-topic-draft="true"
        >
          <span className="min-w-0 break-words">
            {t('journal.lessonMode.topicDraft', { topic: draft.topic })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              writeDraft(draftKey, null);
              setDraft(null);
            }}
          >
            {t('journal.lessonMode.discard')}
          </Button>
        </p>
      )}
      {lesson.lock.canRequest && <AskToEdit lesson={lesson} />}
    </div>
  );
}

/** "Ask to edit this lesson": the unlock request of the edit period (task 11.38, decision 1). */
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
