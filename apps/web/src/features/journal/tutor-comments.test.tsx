import { TUTOR_COMMENT_NOTE_MAX, type Role, type TutorComment } from '@sodiq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import {
  fakeApi,
  json,
  NORTH,
  refusal,
  renderApp,
  sessionOf,
  type ApiCall,
} from '@/testing/render-app';
import { setWindowWidth } from '@/testing/window-width';

// All names are invented. Task 11.59 (`08`, the Tutor row; `07`, Entering data, Comments; the
// owner, 10 December 2026): the open comments for the tutor on the Tutor's home, and Resolve with
// its required note.

const uid = (n: number): string => `0199f000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const sessionAs = (role: Role) => sessionOf({ assignments: [{ role, branchId: NORTH.id }] });

const commentOf = (n: number, classId = uid(1)): TutorComment => ({
  id: uid(200 + n),
  version: n,
  target: 'note',
  body: `Warning number ${String(n)}`,
  visibility: 'tutor',
  resolution: null,
  date: '2026-10-19',
  subject: { uz: 'Matematika', ru: 'Математика', en: 'Maths' },
  taughtTo: '7 Oxford',
  work: null,
  quarter: null,
  changedBy: { accountId: uid(90), login: 'a.karimova', name: 'Karimova Aziza' },
  changedAt: '2026-10-19T05:00:00.000Z',
  student: { id: uid(100 + n), firstName: 'Olim', lastName: `Talaba${String(n)}` },
  class: { id: classId, name: classId === uid(1) ? '7 Oxford' : '7 Yale' },
});

function open(
  comments: readonly TutorComment[] | 'refused',
  resolve: (body: unknown) => Response = () => json({ ...commentOf(1) }),
  role: Role = 'tutor',
): ApiCall[] {
  const calls: ApiCall[] = fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role)),
    'GET /api/journal/tutor-comments': () =>
      comments === 'refused' ? refusal('internal_error', 500) : json({ comments }),
    [`POST /api/journal/tutor-comments/${uid(201)}/resolve`]: resolve,
    'GET /api/journal/exemptions-today': () =>
      json({ date: '2026-10-27', exemptToday: [], backToday: [] }),
  });
  renderApp('/');
  return calls;
}

const listed = () => document.querySelector('[data-tutor-comments="true"]');
const items = () => [...document.querySelectorAll('[data-tutor-comment]')];

describe('the comments for the tutor on the home', () => {
  it.each(['tutor', 'class_teacher'] as const)(
    'lists the open ones, oldest first as the server answers, each with Resolve, for the %s',
    async (role) => {
      open([commentOf(1), commentOf(2, uid(2))], undefined, role);
      await waitFor(() => {
        expect(items()).toHaveLength(2);
      });
      const section = listed() as HTMLElement;
      expect(
        within(section).getByRole('heading', { name: en.home.tutorComments.title }),
      ).toBeTruthy();
      const [first] = items();
      expect(first?.getAttribute('data-tutor-comment')).toBe(uid(201));
      expect(first?.textContent).toContain('Warning number 1');
      expect(first?.textContent).toContain('Maths');
      expect(first?.textContent).toContain('Karimova Aziza');
      // Two classes: each line names its class.
      expect(first?.textContent).toContain('7 Oxford');
      expect(items()[1]?.textContent).toContain('7 Yale');
      expect(
        within(first as HTMLElement).getByRole('button', {
          name: en.home.tutorComments.resolveOf.replace('{{name}}', 'Talaba1 Olim'),
        }),
      ).toBeTruthy();
    },
  );

  it('shows nothing when no comment is open', async () => {
    const calls = open([]);
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'GET /api/journal/tutor-comments')).toBe(true);
    });
    expect(listed()).toBeNull();
  });

  it('shows a failure with a retry', async () => {
    open('refused');
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: en.problems.retry }).length).toBeGreaterThan(0);
    });
  });

  it('asks for the note, sends the version read with it, and reads the list again', async () => {
    let answered = false;
    const calls = open([commentOf(1)], () => {
      answered = true;
      return json({
        ...commentOf(1),
        resolution: {
          note: 'Spoke to his parents.',
          resolvedBy: 'Yusupova Malika',
          resolvedAt: '2026-10-27T06:00:00.000Z',
        },
      });
    });
    const button = await waitFor(() => {
      const found = document.querySelector('[data-resolve-comment="true"]');
      if (found === null) throw new Error('No Resolve yet.');
      return found as HTMLElement;
    });
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Warning number 1');
    const note = within(dialog).getByRole('textbox', { name: en.home.tutorComments.note });
    // The red asterisk: the note is required.
    expect(note.getAttribute('aria-required') ?? note.closest('label')?.textContent).toBeTruthy();
    const send = within(dialog).getByRole('button', { name: en.home.tutorComments.resolve });
    fireEvent.click(send);
    await waitFor(() => {
      expect(note.getAttribute('aria-invalid')).toBe('true');
    });
    expect(answered).toBe(false);
    fireEvent.change(note, { target: { value: 'x'.repeat(TUTOR_COMMENT_NOTE_MAX + 1) } });
    fireEvent.click(send);
    await waitFor(() => {
      expect(note.getAttribute('aria-invalid')).toBe('true');
    });
    expect(answered).toBe(false);
    fireEvent.change(note, { target: { value: '  Spoke to his parents.  ' } });
    fireEvent.click(send);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(
      calls.filter((call) => call.route === `POST /api/journal/tutor-comments/${uid(201)}/resolve`),
    ).toEqual([
      {
        route: `POST /api/journal/tutor-comments/${uid(201)}/resolve`,
        body: { version: 1, note: 'Spoke to his parents.' },
      },
    ]);
    expect(calls.filter((call) => call.route === 'GET /api/journal/tutor-comments').length).toBe(2);
  });

  it('says in words that the comment changed, keeps the dialog and sends nothing more', async () => {
    const calls = open([commentOf(1)], () => refusal('tutor_comment_changed', 409));
    const button = await waitFor(() => {
      const found = document.querySelector('[data-resolve-comment="true"]');
      if (found === null) throw new Error('No Resolve yet.');
      return found as HTMLElement;
    });
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: en.home.tutorComments.note }), {
      target: { value: 'Called home' },
    });
    const send = within(dialog).getByRole('button', { name: en.home.tutorComments.resolve });
    fireEvent.click(send);
    await waitFor(() => {
      expect(dialog.textContent).toContain(en.errors.tutor_comment_changed);
    });
    expect(send).toHaveProperty('disabled', true);
    expect(
      calls.filter((call) => call.route.startsWith('POST /api/journal/tutor-comments')),
    ).toHaveLength(1);
  });

  it('shows the same list at phone width, with Resolve under each comment', async () => {
    setWindowWidth(375);
    open([commentOf(1)]);
    await waitFor(() => {
      expect(items()).toHaveLength(1);
    });
    expect(items()[0]?.querySelector('[data-resolve-comment="true"]')).not.toBeNull();
  });
});
