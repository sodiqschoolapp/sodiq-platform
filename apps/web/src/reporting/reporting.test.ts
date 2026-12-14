import type { ErrorEvent } from '@sentry/browser';
import { describe, expect, it, vi } from 'vitest';
import type { BrowserClient } from '@sentry/browser';
import {
  pageOf,
  REPORTED_KEYS,
  reportedEvent,
  reportingIntegrations,
  rootOptions,
} from './reporting';

const INVENTED_PERSON = 'Nodira Rasulova';

/** An event as the SDK could build it in a browser, with everything that must not leave. */
function fullEvent(): ErrorEvent {
  return {
    type: undefined,
    event_id: 'e1',
    timestamp: 1_760_000_000,
    platform: 'javascript',
    level: 'error',
    environment: 'test',
    release: 'abc123',
    sdk: { name: 'sentry.javascript.browser', version: '0.0.0' },
    transaction: `/people?search=${encodeURIComponent(INVENTED_PERSON)}`,
    breadcrumbs: [{ category: 'fetch', data: { url: `/api/people?search=${INVENTED_PERSON}` } }],
    contexts: { browser: { name: 'Chrome' }, os: { name: 'Windows' } },
    extra: { row: { name: INVENTED_PERSON } },
    user: { id: 'account-1', ip_address: '10.0.0.1' },
    tags: { page: 'people' },
    request: {
      url: `https://app-test.example/people?search=${encodeURIComponent(INVENTED_PERSON)}#row-3`,
      headers: { 'User-Agent': 'Chrome', Referer: `https://app-test.example/people?search=x` },
    },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'x is not a function',
          mechanism: { type: 'onerror', handled: false },
          stacktrace: {
            frames: [
              {
                filename: 'index-abc.js',
                function: 'draw',
                lineno: 1,
                vars: { p: INVENTED_PERSON },
              },
            ],
          },
        },
      ],
    },
  };
}

// docs/spec/13-technology.md, Monitoring: Sentry for errors. CLAUDE.md: no
// personal data in error reports. The list pattern puts the typed search in
// the address of the page (0.8b-1), so the address leaves without its query.
describe('what a report of the web app holds', () => {
  it('keeps exactly the allowed keys, whatever the SDK added', () => {
    expect(Object.keys(reportedEvent(fullEvent())).sort()).toEqual([...REPORTED_KEYS].sort());
    expect(Object.keys(fullEvent()).length).toBeGreaterThan(REPORTED_KEYS.length);
  });

  it('keeps the page without its query and hash, and no header', () => {
    expect(reportedEvent(fullEvent()).request).toEqual({ url: 'https://app-test.example/people' });
    expect(reportedEvent({ ...fullEvent(), request: {} })).not.toHaveProperty('request');
  });

  it('keeps the error with its frames, without their variables', () => {
    expect(reportedEvent(fullEvent()).exception).toEqual({
      values: [
        {
          type: 'TypeError',
          value: 'x is not a function',
          mechanism: { type: 'onerror', handled: false },
          stacktrace: { frames: [{ filename: 'index-abc.js', function: 'draw', lineno: 1 }] },
        },
      ],
    });
  });

  it('leaves nothing of the person, the session, the search or the browser', () => {
    const text = JSON.stringify(reportedEvent(fullEvent()));

    for (const secret of [
      INVENTED_PERSON,
      'Nodira',
      'search=',
      '#row-3',
      'account-1',
      '10.0.0.1',
      'Chrome',
      'Windows',
      'Referer',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it.each([
    ['https://app-test.example/people?search=x', 'https://app-test.example/people'],
    ['https://app-test.example/people#row', 'https://app-test.example/people'],
    ['/journal/42?week=3#cell', '/journal/42'],
    ['/timetable', '/timetable'],
    // Task 11.64: a card's key never leaves the browser in a report.
    ['https://app-test.example/card/Ab3dEf6hIj9kLm2nOp5qRs', 'https://app-test.example/card/:key'],
  ])('cuts %s to %s', (url, page) => {
    expect(pageOf(url)).toBe(page);
  });
});

describe("React's root", () => {
  it('reports a fault it caught and one nobody caught, and prints both', () => {
    const report = vi.fn();
    const printed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const options = rootOptions(report);
    const uncaught = new Error('while drawing');
    const caught = new Error('in a boundary');

    options.onUncaughtError(uncaught);
    options.onCaughtError(caught);

    expect(report.mock.calls).toEqual([[uncaught], [caught]]);
    expect(printed.mock.calls).toEqual([[uncaught], [caught]]);
    printed.mockRestore();
  });
});

// Sentry, 1 to 3 December 2026: about 245 "Script error." events of Telegram's browser on the
// parents' pages, which the SDK's own filters drop and `defaultIntegrations: false` had
// switched off.
describe('the integrations of the reports', () => {
  const filters = () => {
    const found = reportingIntegrations().find((one) => one.name === 'EventFilters');
    if (found?.processEvent === undefined) throw new Error('No event filters.');
    return found.processEvent.bind(found);
  };
  // The filters read only the client's options; this client has none.
  const client = { getOptions: () => ({}) } as unknown as BrowserClient;
  const errorOf = (type: string, value: string): ErrorEvent => ({
    type: undefined,
    exception: { values: [{ type, value, mechanism: { type: 'onerror', handled: false } }] },
  });

  it('are the global handlers, the repeat filter and the event filters, nothing else', () => {
    expect(reportingIntegrations().map((one) => one.name)).toEqual([
      'GlobalHandlers',
      'Dedupe',
      'EventFilters',
    ]);
  });

  it('drop an error the browser hides and the ResizeObserver notice', () => {
    expect(filters()(errorOf('Error', 'Script error.'), {}, client)).toBeNull();
    expect(
      filters()(
        errorOf('Error', 'ResizeObserver loop completed with undelivered notifications.'),
        {},
        client,
      ),
    ).toBeNull();
  });

  it('keep a fault of the app', () => {
    const fault = errorOf('NotFoundError', "Failed to execute 'removeChild' on 'Node'");
    expect(filters()(fault, {}, client)).toBe(fault);
  });
});
