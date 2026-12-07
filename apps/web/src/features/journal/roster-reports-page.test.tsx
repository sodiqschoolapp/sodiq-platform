import type { RosterReport } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, renderApp, sessionOf } from '@/testing/render-app';

// Task 11.56 (`05`, Roster reports): the page of the reports that a student is not in a group or
// class, its state filter, its side panel with the links and the handled mark, and the links from
// the Groups and Classes pages. All names are invented.

const uid = (n: number): string => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const LIST = 'GET /api/journal/roster-reports';

const report = (n: number, fields: Partial<RosterReport> = {}): RosterReport => ({
  id: uid(100 + n),
  student: { id: uid(200 + n), name: `Tursunov Bekzod ${String(n)}`, uid: `S-00${String(n)}` },
  unit: { kind: 'group', id: uid(300 + n), name: `7B English ${String(n)}` },
  subject: { id: uid(400), names: { uz: 'Ingliz tili', ru: 'Английский язык', en: 'English' } },
  journalId: uid(500 + n),
  lesson: { id: uid(600 + n), date: `2026-12-0${String(n)}`, start: 1 },
  sentBy: { staffId: uid(700), name: 'Karimova Nodira' },
  sentAt: `2026-12-0${String(n)}T06:00:00.000Z`,
  message: n === 1 ? null : `Moved to another group ${String(n)}.`,
  handledAt: null,
  handledBy: null,
  ...fields,
});

const HANDLER = { accountId: uid(900), login: 'd.saidova', name: 'Saidova Dilnoza' };

const session = (
  role: 'academic_vice_principal' | 'head_teacher' | 'principal' = 'academic_vice_principal',
) => sessionOf({ assignments: [{ role, branchId: NORTH.id }], branches: [NORTH] });

const cellsOf = (): string[][] =>
  [...document.querySelectorAll('tbody tr')].map((one) =>
    [...one.querySelectorAll('td')].map((cell) => cell.textContent),
  );

/** Opens the row whose cells hold `text` by its student's cell. */
async function openRow(text: string) {
  await waitFor(() => {
    expect(cellsOf().some((row) => row.some((cell) => cell.includes(text)))).toBe(true);
  });
  const row = [...document.querySelectorAll('tbody tr')].find((one) =>
    one.textContent.includes(text),
  );
  const button = row?.querySelector('button');
  if (!(button instanceof HTMLElement)) throw new Error(`No row ${text}`);
  fireEvent.click(button);
  return screen.findByRole('complementary');
}

const valueOf = (panel: HTMLElement, label: string): Element | null | undefined =>
  [...panel.querySelectorAll('dt')].find((one) => one.textContent === label)?.nextElementSibling;

describe('the Roster reports page', () => {
  it('lists each report with its student, group, subject, lesson date, sender, message and state', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      [LIST]: () =>
        json({
          reports: [
            report(2),
            report(1, {
              unit: { kind: 'class', id: uid(301), name: '7B' },
              handledAt: '2026-12-02T05:00:00.000Z',
              handledBy: HANDLER,
            }),
          ],
        }),
    });
    renderApp('/groups/roster-reports', 'en');
    await screen.findByRole('heading', { name: en.journal.rosterReports.title, level: 1 });
    await waitFor(() => {
      expect(cellsOf()).toHaveLength(2);
    });
    const [open, handled] = cellsOf();
    expect(open).toEqual(
      expect.arrayContaining([
        'Tursunov Bekzod 2',
        '7B English 2',
        'English',
        'Karimova Nodira',
        'Moved to another group 2.',
        en.journal.rosterReports.state_open,
      ]),
    );
    expect(handled).toEqual(
      expect.arrayContaining(['Tursunov Bekzod 1', '7B', en.journal.rosterReports.state_handled]),
    );
  });

  it('filters the open reports from the address', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      [LIST]: () =>
        json({
          reports: [
            report(2),
            report(1, { handledAt: '2026-12-02T05:00:00.000Z', handledBy: HANDLER }),
          ],
        }),
    });
    renderApp(
      `/groups/roster-reports?f=${encodeURIComponent(JSON.stringify({ state: 'open' }))}`,
      'en',
    );
    await waitFor(() => {
      expect(cellsOf()).toHaveLength(1);
    });
    expect(cellsOf()[0]).toContain('Tursunov Bekzod 2');
  });

  it('opens a report from its row with links to the student and the group set, and marks it handled, then new', async () => {
    let stored = report(2);
    const calls = fakeApi({
      'GET /api/auth/session': () => json(session()),
      [LIST]: () => json({ reports: [stored] }),
      [`POST /api/journal/roster-reports/${uid(102)}/handled`]: (body) => {
        const handled = (body as { handled: boolean }).handled;
        stored = handled
          ? { ...stored, handledAt: '2026-12-07T05:00:00.000Z', handledBy: HANDLER }
          : { ...stored, handledAt: null, handledBy: null };
        return json(stored);
      },
    });
    renderApp('/groups/roster-reports', 'en');
    const panel = await openRow('Tursunov Bekzod 2');
    expect(within(panel).getByText('Moved to another group 2.')).toBeDefined();
    const student = panel.querySelector(`a[data-roster-student="${uid(202)}"]`);
    expect(student?.getAttribute('href')).toBe(`/people/students?open=${uid(202)}`);
    const group = panel.querySelector(`a[data-roster-unit="${uid(302)}"]`);
    expect(group?.getAttribute('href')).toBe(`/groups/sets/${uid(302)}`);

    fireEvent.click(
      await screen.findByRole('button', { name: en.journal.rosterReports.markHandled }),
    );
    await screen.findByRole('button', { name: en.journal.rosterReports.markNew });
    await waitFor(() => {
      expect(valueOf(panel, en.journal.rosterReports.state)?.textContent).toContain(
        'Saidova Dilnoza',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: en.journal.rosterReports.markNew }));
    await screen.findByRole('button', { name: en.journal.rosterReports.markHandled });
    expect(
      calls
        .filter((call) => call.route === `POST /api/journal/roster-reports/${uid(102)}/handled`)
        .map((call) => call.body),
    ).toEqual([{ handled: true }, { handled: false }]);
  });

  it('links a class report to the class', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      [LIST]: () =>
        json({ reports: [report(3, { unit: { kind: 'class', id: uid(303), name: '7B' } })] }),
    });
    renderApp('/groups/roster-reports', 'en');
    const panel = await openRow('Tursunov Bekzod 3');
    expect(valueOf(panel, en.journal.rosterReports.unit_class)?.textContent).toBe('7B');
    expect(panel.querySelector(`a[data-roster-unit="${uid(303)}"]`)?.getAttribute('href')).toBe(
      `/classes?open=${uid(303)}`,
    );
  });

  it('says what the page is for while there is no report, and shows a failure with a retry', async () => {
    let fail = true;
    fakeApi({
      'GET /api/auth/session': () => json(session('head_teacher')),
      [LIST]: () => (fail ? json({ code: 'internal', message: 'x' }, 500) : json({ reports: [] })),
    });
    renderApp('/groups/roster-reports', 'en');
    const retry = await screen.findByRole('button', { name: en.problems.retry });
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText(en.journal.rosterReports.empty)).toBeDefined();
  });

  it('is linked from the Groups page for a reader of the reports', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/groups': () => json({ groups: [] }),
    });
    renderApp('/groups', 'en');
    const link = await screen.findByRole('link', { name: en.journal.rosterReports.title });
    expect(link.getAttribute('href')).toBe('/groups/roster-reports');
  });

  it('is linked from the Classes page for a reader of the reports', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      'GET /api/classes': () => json({ classes: [] }),
    });
    renderApp('/classes', 'en');
    const link = await screen.findByRole('link', { name: en.journal.rosterReports.title });
    expect(link.getAttribute('href')).toBe('/groups/roster-reports');
  });

  it('is not linked from the Groups and Classes pages for the Principal, who does not read the reports', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session('principal')),
      'GET /api/groups': () => json({ groups: [] }),
      'GET /api/classes': () => json({ classes: [] }),
    });
    renderApp('/groups', 'en');
    await screen.findByRole('heading', { level: 1 });
    // The page's own links are drawn with the header: the reports' is not among them.
    await waitFor(() => {
      expect(document.querySelector('a[href="/groups/roster-reports"]')).toBeNull();
    });
    renderApp('/classes', 'en');
    await screen.findByRole('heading', { name: en.classes.title, level: 1 });
    expect(document.querySelector('a[href="/groups/roster-reports"]')).toBeNull();
  });

  it('names a student now in another branch by that, with no link, and shows the lesson time', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(session()),
      [LIST]: () =>
        json({
          reports: [
            report(4, {
              student: { id: uid(204), name: null, uid: null },
              lesson: { id: null, date: '2026-12-04', start: 8 * 60 + 30 },
            }),
          ],
        }),
    });
    renderApp('/groups/roster-reports', 'en');
    const panel = await openRow(en.journal.rosterReports.studentElsewhere);
    expect(valueOf(panel, en.journal.rosterReports.fields.student)?.textContent).toBe(
      en.journal.rosterReports.studentElsewhere,
    );
    expect(panel.querySelector('a[data-roster-student]')).toBeNull();
    expect(valueOf(panel, en.journal.rosterReports.fields.lesson)?.textContent).toContain('08:30');
  });
});
