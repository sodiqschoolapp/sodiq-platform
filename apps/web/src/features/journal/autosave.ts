import { useEffect, useRef, useState } from 'react';
import { useUnsentEntry } from '@/components/unsent/unsent-changes';
import type { SaveState } from '@/components/save-mark';

/**
 * A text of the journal saved while it is typed (the owner, 5 December 2026: "in some places we
 * have auto save, in some we have a Save button. We should fix that"): a moment after the last key,
 * on leaving the field and on Enter, one save at a time; the keys typed while a save is on its way
 * go in one more save after its answer. It is the topic field's way (`lesson-mode-topic.tsx`, task
 * 11.44) for the titles of works and the comments.
 *
 * Nothing typed is dropped (`12`, No lost work): what is not saved yet is an entry of the tab's
 * unsent store (the banner, the warning before leaving); a refusal about the value is shown and the
 * text stays, and it is sent again only after a change; no answer offers "tap to try again".
 */

/** A save a moment after the last key, as the topic's (`TOPIC_PAUSE_MS`). */
export const AUTOSAVE_PAUSE_MS = 800;

/**
 * `saved`; `failed` with no answer or a fault of the server; `refused` about the value; `kept`
 * when the person chose to keep the stored value (a confirmation declined): the field shows it again.
 */
export type AutoSaved = 'saved' | 'failed' | 'kept' | { refused: unknown };

export interface Autosave<T> {
  /** What the field shows. */
  readonly value: T;
  /** A change typed: the save follows after the pause. */
  readonly type: (next: T) => void;
  /** Sends now what waits for its pause (leaving the field, Enter). */
  readonly flush: () => void;
  /** Sends again after "not saved" with no answer. */
  readonly retry: () => void;
  readonly state: SaveState | undefined;
  /** The refusal of the server about the value sent, `null` when none. */
  readonly refused: unknown;
  /** Whether the field holds something the server does not have. */
  readonly unsent: boolean;
  /** The value typed last, also before it is drawn. */
  readonly current: () => T;
}

export interface AutosaveOptions<T> {
  /** What the server has now, as the last read gives it. */
  readonly stored: T;
  /** Whether two values are the same for the server (a trimmed text). */
  readonly same: (a: T, b: T) => boolean;
  /** Whether a value may be sent at all (a title not empty, not too long); checked at the send. */
  readonly sendable?: (value: T) => boolean;
  /** Sends the value, on the base it was typed on. */
  readonly save: (value: T, base: T) => Promise<AutoSaved>;
  /** A value typed elsewhere and not saved yet (the rest of a title typed while it was added). */
  readonly start?: T;
  /** Told once the field took `start`: the caller hands it to no other field. */
  readonly onStarted?: () => void;
  /**
   * The stored value is what this person just saved from another field (the title that added the
   * work): the field opens with its "saved" sign, and `onStarted` is told.
   */
  readonly startSaved?: boolean;
  /** The label of the entry in the unsent store. */
  readonly label: string;
  readonly focus: () => void;
  /**
   * Whether the pause after the last key sends (default). `false` while a save would ask a
   * question first (a total over numbers already typed): it waits for leaving the field or Enter,
   * so no dialog opens between two keys.
   */
  readonly pause?: boolean;
}

export function useAutosave<T>({
  stored,
  same,
  sendable = () => true,
  save,
  start,
  onStarted,
  startSaved = false,
  label,
  focus,
  pause = true,
}: AutosaveOptions<T>): Autosave<T> {
  const [first] = useState<T>(() => start ?? stored);
  const [value, setValue] = useState<T>(first);
  const [state, setState] = useState<SaveState | undefined>(
    start === undefined && startSaved ? 'saved' : undefined,
  );
  const [refused, setRefused] = useState<unknown>(null);
  // The value the server refused: sent again only after a change.
  const refusedValue = useRef<T | null>(null);
  const base = useRef<T>(stored);
  // The base as drawn: whether the field holds something unsent.
  const [baseShown, setBaseShown] = useState<T>(stored);
  const setBase = (next: T) => {
    base.current = next;
    setBaseShown(next);
  };
  const latest = useRef<T>(first);
  const flight = useRef<Promise<AutoSaved> | null>(null);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The newest functions of the caller, for a save that runs after a pause.
  const given = useRef({ same, sendable, save });
  useEffect(() => {
    given.current = { same, sendable, save };
  });

  const stopTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const send = (): void => {
    stopTimer();
    if (flight.current !== null) {
      again.current = true;
      return;
    }
    const { same: equal, sendable: may, save: call } = given.current;
    const now = latest.current;
    if (equal(now, base.current)) return;
    const shown = refusedValue.current;
    if (shown !== null && equal(shown, now)) return;
    if (!may(now)) return;
    const sentBase = base.current;
    setState('saving');
    const sent = call(now, sentBase);
    flight.current = sent;
    void sent.then((answer) => {
      flight.current = null;
      if (answer === 'saved') {
        setBase(now);
        setState(given.current.same(latest.current, now) ? 'saved' : undefined);
        if (again.current) {
          again.current = false;
          sendRef.current();
        }
        return;
      }
      again.current = false;
      if (answer === 'kept') {
        // The stored value stays: what was typed is dropped, as the person chose.
        latest.current = base.current;
        setValue(base.current);
        setState(undefined);
        return;
      }
      setState('failed');
      if (typeof answer === 'object') {
        refusedValue.current = now;
        setRefused(answer.refused);
      }
    });
  };
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  // A value typed elsewhere is sent at once.
  useEffect(() => {
    if (start === undefined) {
      if (startSaved) onStarted?.();
      return;
    }
    onStarted?.();
    sendRef.current();
    // Only on the first drawing.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The field leaving the screen while its pause runs sends the save, never drops it.
  useEffect(
    () => () => {
      if (timer.current !== null) sendRef.current();
    },
    [],
  );

  // A value read from the server (someone else's, or this field's own save) is shown when the
  // field holds nothing unsent, and becomes the base of the next save. After a refusal, the value
  // read now is the base the person saw refused against: the next change is sent on it.
  const seen = useRef<T>(stored);
  useEffect(() => {
    const { same: equal } = given.current;
    if (equal(stored, seen.current)) return;
    seen.current = stored;
    if (flight.current !== null || equal(stored, base.current)) return;
    if (equal(latest.current, base.current)) {
      setBase(stored);
      latest.current = stored;
      setValue(stored);
      return;
    }
    if (refusedValue.current !== null) setBase(stored);
    // Only the stored value decides (`same` compares it with the last one seen); the rest are refs.
  }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps

  const unsent = !same(value, baseShown);
  useUnsentEntry(
    unsent || state === 'failed'
      ? {
          label,
          state: state === 'failed' ? 'failed' : 'typed',
          discard: () => {
            // Leaving without saving: nothing more is sent.
            stopTimer();
            latest.current = base.current;
            setValue(base.current);
            setState(undefined);
          },
          focus,
          settled: async () => {
            await flight.current;
          },
        }
      : null,
  );

  const type = (next: T) => {
    latest.current = next;
    setValue(next);
    setState(undefined);
    setRefused(null);
    refusedValue.current = null;
    stopTimer();
    if (pause && !given.current.same(next, base.current)) {
      timer.current = setTimeout(() => {
        timer.current = null;
        sendRef.current();
      }, AUTOSAVE_PAUSE_MS);
    }
  };

  return {
    value,
    type,
    flush: () => {
      sendRef.current();
    },
    retry: () => {
      sendRef.current();
    },
    state,
    refused,
    unsent,
    current: () => latest.current,
  };
}
