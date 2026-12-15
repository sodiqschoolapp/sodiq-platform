import type { CardLesson, StudentCard } from '@sodiq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { uz } from '@/i18n/locales/uz';
import { fakeApi, json, refusal, renderApp } from '@/testing/render-app';

const KEY = 'Ab3dEf6hIj9kLm2nOp5qRs';
const PATH = `/card/${KEY}`;
const ROUTE = `GET /api/student-cards/${KEY}`;

const MATHS: CardLesson = {
  subject: { uz: 'Matematika', ru: 'Математика', en: 'Mathematics' },
  room: '204',
  soat: 3,
  start: '10:00',
  end: '10:45',
};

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
  now: { kind: 'lesson', lesson: MATHS },
  next: {
    subject: { uz: 'Ona tili', ru: 'Родной язык', en: 'Native language' },
    room: null,
    soat: null,
    start: '11:00',
    end: '11:45',
    exempt: false,
  },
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

  // Task 11.65: where the student should be now (`04`, The card page; edge/students-classes-groups).
  describe('where the student should be now', () => {
    const page = en.studentCards.page;
    const lessonSoat = (lesson: CardLesson) =>
      page.lessonSoat
        .replace('{{soat}}', String(lesson.soat))
        .replace('{{start}}', lesson.start)
        .replace('{{end}}', lesson.end);

    it('shows the lesson under way with its room, soat and times, and the next one with no room', async () => {
      fakeApi({ [ROUTE]: () => json(CARD) });
      renderApp(PATH);
      await screen.findByRole('heading', { name: 'Malika Rahimova' });
      expect(field('now')).toBe(
        `${page.now}: Mathematics, ${page.room.replace('{{room}}', '204')}, ${lessonSoat(MATHS)}`,
      );
      // No soat: the times only; no room: "no room".
      expect(field('next')).toBe(`${page.next}: Native language, ${page.noRoom}, 11:00–11:45`);
    });

    it('says free now, exempt from the lesson under way, and an exempt next lesson', async () => {
      fakeApi({
        [ROUTE]: () =>
          json({ ...CARD, now: { kind: 'free', exempt: true }, next: { ...MATHS, exempt: true } }),
      });
      renderApp(PATH);
      await screen.findByRole('heading', { name: 'Malika Rahimova' });
      expect(field('now')).toBe(`${page.freeNow}, ${page.exemptNow}`);
      expect(field('next')).toBe(
        `${page.next}: Mathematics, ${page.room.replace('{{room}}', '204')}, ${lessonSoat(MATHS)} · ${page.nextExempt}`,
      );
    });

    it('says free now and no more lessons today', async () => {
      fakeApi({
        [ROUTE]: () => json({ ...CARD, now: { kind: 'free', exempt: false }, next: null }),
      });
      renderApp(PATH);
      await screen.findByRole('heading', { name: 'Malika Rahimova' });
      expect(field('now')).toBe(page.freeNow);
      expect(field('next')).toBe(page.noMoreLessons);
    });

    it('switches to Uzbek in place, with the soat and room in Uzbek', async () => {
      fakeApi({ [ROUTE]: () => json(CARD) });
      renderApp(PATH);
      await screen.findByRole('heading', { name: 'Malika Rahimova' });
      fireEvent.change(screen.getByLabelText(en.language.label), { target: { value: 'uz' } });
      const page = uz.studentCards.page;
      await waitFor(() => {
        expect(field('now')).toBe(
          `${page.now}: Matematika, ${page.room.replace('{{room}}', '204')}, ${page.lessonSoat
            .replace('{{soat}}', '3')
            .replace('{{start}}', '10:00')
            .replace('{{end}}', '10:45')}`,
        );
      });
      expect(field('next')).toBe(`${page.next}: Ona tili, ${page.noRoom}, 11:00–11:45`);
    });

    it('speaks Russian', async () => {
      fakeApi({ [ROUTE]: () => json(CARD) });
      renderApp(PATH, 'ru');
      await screen.findByRole('heading', { name: 'Malika Rahimova' });
      await waitFor(() => {
        expect(field('now')).toBe(
          `${ru.studentCards.page.now}: Математика, ${ru.studentCards.page.room.replace('{{room}}', '204')}, 3-й урок, 10:00–10:45`,
        );
      });
      expect(field('next')).toContain(ru.studentCards.page.noRoom);
    });
  });
});
