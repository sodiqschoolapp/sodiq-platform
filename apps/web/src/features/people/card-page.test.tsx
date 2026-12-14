import type { StudentCard } from '@sodiq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { fakeApi, json, refusal, renderApp } from '@/testing/render-app';

const KEY = 'Ab3dEf6hIj9kLm2nOp5qRs';
const PATH = `/card/${KEY}`;
const ROUTE = `GET /api/student-cards/${KEY}`;

const CARD: StudentCard = {
  firstName: 'Malika',
  lastName: 'Rahimova',
  uid: '2507014',
  branch: 'Chilonzor',
  grade: 9,
  className: '9 Oxford',
  hasPhoto: false,
  exemptions: [
    { allSubjects: true, subjects: [], end: { kind: 'lessons', lessons: [3, 4] } },
    {
      allSubjects: false,
      subjects: [{ uz: 'Fizika', ru: 'Физика', en: 'Physics' }],
      end: { kind: 'until', date: '2026-10-20' },
    },
    {
      allSubjects: false,
      subjects: [{ uz: 'Kimyo', ru: 'Химия', en: 'Chemistry' }],
      end: { kind: 'year_end' },
    },
  ],
  readAt: '2026-10-15T05:00:00.000Z',
};

const field = (name: string) => document.querySelector(`[data-card="${name}"]`)?.textContent;

// Task 11.64: docs/spec/04-people.md, Student cards, The card page (no sign-in; only the named
// fields; "This card is not valid" for any key that does not work; the reader's language, with
// a switch; not listed by search engines).
describe('the student card page', () => {
  it('shows the named fields and the exemptions of today, with initials and no sign-in', async () => {
    const calls = fakeApi({ [ROUTE]: () => json(CARD) });
    renderApp(PATH);
    expect(await screen.findByRole('heading', { name: 'Malika Rahimova' })).toBeDefined();
    expect(field('uid')).toBe('2507014');
    expect(field('branch')).toBe('Chilonzor');
    expect(field('class')).toBe('9 Oxford');
    expect(field('school')).toBe(en.studentCards.page.school);
    expect(screen.getByText('MR')).toBeDefined();
    const lines = [...document.querySelectorAll('[data-card="exemptions"] li')].map(
      (line) => line.textContent,
    );
    expect(lines).toEqual([
      `${en.studentCards.page.allSubjects} · ${en.studentCards.page.lessons.replace('{{list}}', `3${en.studentCards.page.and}4`)}`,
      `Physics · ${en.studentCards.page.until.replace('{{date}}', '20 October 2026')}`,
      `Chemistry · ${en.studentCards.page.yearEnd}`,
    ]);
    expect(field('read-at')).toContain('15 Oct 2026');
    // Only the card is read: no photo without one, no session, nothing else.
    expect(
      calls.map((call) => call.route).filter((route) => route !== 'GET /api/auth/session'),
    ).toEqual([ROUTE]);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });

  it('says there are no exemptions today and no class', async () => {
    fakeApi({
      [ROUTE]: () => json({ ...CARD, exemptions: [], grade: null, className: null, uid: null }),
    });
    renderApp(PATH);
    expect(await screen.findByText(en.studentCards.page.noExemptions)).toBeDefined();
    expect(field('class')).toBe(en.studentCards.page.noClass);
    expect(field('uid')).toBe('—');
  });

  it('shows only "This card is not valid" for a key that does not work', async () => {
    fakeApi({ [ROUTE]: () => refusal('card_not_valid', 404) });
    renderApp(PATH);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(en.studentCards.page.notValid);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('button', { name: en.studentCards.page.retry })).toBeNull();
  });

  it('asks to wait after too many misses, with no retry', async () => {
    fakeApi({ [ROUTE]: () => refusal('too_many_attempts', 429, 30) });
    renderApp(PATH);
    expect((await screen.findByRole('alert')).textContent).toBe(en.studentCards.page.tooMany);
    expect(screen.queryByRole('button', { name: en.studentCards.page.retry })).toBeNull();
  });

  it('offers a retry when the card could not be read', async () => {
    let calls = 0;
    fakeApi({
      [ROUTE]: () => {
        calls += 1;
        return calls === 1 ? refusal('internal_error', 500) : json(CARD);
      },
    });
    renderApp(PATH);
    fireEvent.click(await screen.findByRole('button', { name: en.studentCards.page.retry }));
    expect(await screen.findByRole('heading', { name: 'Malika Rahimova' })).toBeDefined();
  });

  it('speaks Russian, with the subjects in Russian', async () => {
    fakeApi({ [ROUTE]: () => json(CARD) });
    renderApp(PATH, 'ru');
    await screen.findByRole('heading', { name: 'Malika Rahimova' });
    await waitFor(() => {
      expect(screen.getByText(ru.studentCards.page.exemptions)).toBeDefined();
    });
    expect(screen.getByText('Физика')).toBeDefined();
  });

  it("opens in the browser's language and switches language in place", async () => {
    fakeApi({ [ROUTE]: () => json(CARD) });
    renderApp(PATH);
    await screen.findByRole('heading', { name: 'Malika Rahimova' });
    expect(screen.getByText(en.studentCards.page.exemptions)).toBeDefined();
    fireEvent.change(screen.getByLabelText(en.language.label), { target: { value: 'ru' } });
    expect(await screen.findByText(ru.studentCards.page.exemptions)).toBeDefined();
    expect(screen.getByText('Физика')).toBeDefined();
  });
});
