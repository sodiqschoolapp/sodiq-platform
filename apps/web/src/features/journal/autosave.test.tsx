import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_PAUSE_MS, useAutosave, type AutoSaved } from './autosave';

/** A save the test answers when it chooses. */
function deferred() {
  let answer: (value: AutoSaved) => void = () => undefined;
  const promise = new Promise<AutoSaved>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

const same = (a: string, b: string) => a.trim() === b.trim();

function setup(stored = '', more: { start?: string; onStarted?: () => void } = {}) {
  const sent: { value: string; base: string }[] = [];
  const answers: ReturnType<typeof deferred>[] = [];
  const save = (value: string, base: string) => {
    sent.push({ value, base });
    const one = deferred();
    answers.push(one);
    return one.promise;
  };
  const hook = renderHook(
    ({ now }: { now: string }) =>
      useAutosave<string>({
        stored: now,
        same,
        sendable: (value) => value.trim() !== '',
        save,
        label: 'Title',
        focus: () => undefined,
        ...more,
      }),
    { initialProps: { now: stored } },
  );
  const answer = async (index: number, value: AutoSaved) => {
    await act(async () => {
      answers[index]?.answer(value);
      await Promise.resolve();
    });
  };
  return { hook, sent, answer };
}

// The owner, 5 December 2026: a text of the journal is saved while typing, as the topic is.
describe('a text saved while typing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves a moment after the last key, not before, and at once on leaving the field', () => {
    const { hook, sent } = setup('Test');
    act(() => {
      hook.result.current.type('Tes');
      hook.result.current.type('Test 2');
    });
    act(() => {
      vi.advanceTimersByTime(AUTOSAVE_PAUSE_MS - 1);
    });
    expect(sent).toEqual([]);
    expect(hook.result.current.unsent).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(sent).toEqual([{ value: 'Test 2', base: 'Test' }]);
    expect(hook.result.current.state).toBe('saving');
  });

  it('sends one save at a time: keys typed meanwhile go in one more save on the new base', async () => {
    const { hook, sent, answer } = setup('A');
    act(() => {
      hook.result.current.type('B');
      hook.result.current.flush();
    });
    act(() => {
      hook.result.current.type('BC');
      hook.result.current.flush();
      hook.result.current.type('BCD');
      hook.result.current.flush();
    });
    expect(sent).toEqual([{ value: 'B', base: 'A' }]);
    await answer(0, 'saved');
    expect(sent).toEqual([
      { value: 'B', base: 'A' },
      { value: 'BCD', base: 'B' },
    ]);
    await answer(1, 'saved');
    expect(hook.result.current.state).toBe('saved');
    expect(hook.result.current.unsent).toBe(false);
  });

  it('keeps a refused text, does not send it again unchanged, and sends it after a change', async () => {
    const { hook, sent, answer } = setup('A');
    act(() => {
      hook.result.current.type('Too long');
      hook.result.current.flush();
    });
    await answer(0, { refused: new Error('refused') });
    expect(hook.result.current.state).toBe('failed');
    expect(hook.result.current.value).toBe('Too long');
    expect(hook.result.current.refused).not.toBeNull();
    act(() => {
      hook.result.current.flush();
    });
    expect(sent).toHaveLength(1);
    act(() => {
      hook.result.current.type('Short');
      hook.result.current.flush();
    });
    expect(sent).toHaveLength(2);
    expect(hook.result.current.refused).toBeNull();
  });

  it('sends again on a retry after no answer', async () => {
    const { hook, sent, answer } = setup('A');
    act(() => {
      hook.result.current.type('B');
      hook.result.current.flush();
    });
    await answer(0, 'failed');
    expect(hook.result.current.state).toBe('failed');
    act(() => {
      hook.result.current.retry();
    });
    expect(sent).toEqual([
      { value: 'B', base: 'A' },
      { value: 'B', base: 'A' },
    ]);
  });

  it('sends nothing that may not be sent (an emptied title)', () => {
    const { hook, sent } = setup('A');
    act(() => {
      hook.result.current.type('  ');
      hook.result.current.flush();
    });
    act(() => {
      vi.advanceTimersByTime(AUTOSAVE_PAUSE_MS);
    });
    expect(sent).toEqual([]);
  });

  it('shows a value read from the server when nothing is unsent, and keeps a typed one', () => {
    const { hook } = setup('A');
    hook.rerender({ now: 'From someone else' });
    expect(hook.result.current.value).toBe('From someone else');
    act(() => {
      hook.result.current.type('Mine');
    });
    hook.rerender({ now: 'Another' });
    expect(hook.result.current.value).toBe('Mine');
  });

  it('keeps the typed spaces when the server reads its own save back trimmed', async () => {
    const { hook, answer } = setup('A');
    act(() => {
      hook.result.current.type('Read ');
      hook.result.current.flush();
    });
    await answer(0, 'saved');
    hook.rerender({ now: 'Read' });
    expect(hook.result.current.value).toBe('Read ');
  });

  it('sends a text typed elsewhere at once, and says it took it', () => {
    const onStarted = vi.fn();
    const { hook, sent } = setup('Quiz', { start: 'Quiz 2', onStarted });
    expect(hook.result.current.value).toBe('Quiz 2');
    expect(sent).toEqual([{ value: 'Quiz 2', base: 'Quiz' }]);
    expect(onStarted).toHaveBeenCalledTimes(1);
  });

  it('sends a save still in its pause when the field leaves the screen', () => {
    const { hook, sent } = setup('A');
    act(() => {
      hook.result.current.type('B');
    });
    hook.unmount();
    expect(sent).toEqual([{ value: 'B', base: 'A' }]);
  });
});
