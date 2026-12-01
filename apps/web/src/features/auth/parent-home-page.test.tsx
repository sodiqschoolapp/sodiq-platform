import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { fakeApi, json, NORTH, nothing, refusal, renderApp, sessionOf } from '@/testing/render-app';

// Task 11.1 (decision 13 of pull request #292): a parent session has its own frame, with no
// staff menu, and reaches no staff page. All names are invented.
const PARENT = sessionOf({
  login: 'd.karimova',
  kind: 'parent',
  fullName: 'Dilfuza Karimova',
  assignments: [],
  branches: [],
});

const CHILD = '0190a000-0000-7000-8000-00000000000a';
const CHAT_A = '0190a000-0000-7000-8000-0000000000c1';
const CHAT_B = '0190a000-0000-7000-8000-0000000000c2';

describe('the frame of a parent', () => {
  it('opens as the account page in the portal’s frame, with language, password, sign-out and the child’s pages', async () => {
    const calls = fakeApi({
      'GET /api/auth/session': () => json(PARENT),
      'GET /api/auth/digest-frequency': () => json({ frequency: 'twice_weekly', chosen: false }),
      'GET /api/portal/children': () =>
        json({
          children: [{ id: CHILD, firstName: 'Anvar', lastName: 'Karimov', className: '7 Oxford' }],
        }),
    });
    renderApp('/parent');
    await screen.findByRole('heading', { name: en.parent.title });
    expect(screen.getByText('Dilfuza Karimova')).toBeDefined();
    expect(screen.getByRole('link', { name: en.parent.password })).toBeDefined();
    expect(screen.getByRole('button', { name: en.parent.signOut })).toBeDefined();
    // The portal's menu keeps to the child: its pages one tap away.
    const [menu] = await screen.findAllByRole('navigation', { name: en.portal.pages });
    await waitFor(() => {
      expect(
        within(menu as HTMLElement)
          .getByRole('link', { name: en.portal.today.title })
          .getAttribute('href'),
      ).toBe(`/portal/${CHILD}/today`);
    });
    // No staff menu, and no call of a staff route: the own digest frequency and children only.
    expect(screen.queryByRole('navigation', { name: en.layout.menu })).toBeNull();
    await waitFor(() => {
      expect(
        calls
          .filter((call) => call.route !== 'GET /api/auth/session')
          .map((call) => call.route)
          .sort(),
      ).toEqual([
        'GET /api/auth/digest-frequency',
        'GET /api/auth/telegram-links',
        'GET /api/portal/children',
      ]);
    });
  });

  it('sends a parent away from a staff page, to the portal (task 11.2)', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT),
      'GET /api/portal/children': () => json({ children: [] }),
    });
    renderApp('/people/staff');
    await screen.findByText(en.portal.noChild);
  });

  // Task 11.35 (`10`, Telegram: "The portal lists the linked chats ... and the parent can unlink
  // any of them").
  it('lists the linked chats with this one marked, and unlinks another after asking', async () => {
    let chats = [
      {
        id: CHAT_A,
        firstName: 'Dilfuza',
        language: 'ru',
        linkedAt: '2026-11-02T05:00:00.000Z',
        phone: '+998901234567',
        current: true,
      },
      {
        id: CHAT_B,
        firstName: null,
        language: 'uz',
        linkedAt: '2026-11-20T05:00:00.000Z',
        phone: null,
        current: false,
      },
    ];
    const calls = fakeApi({
      'GET /api/auth/session': () => json(PARENT),
      'GET /api/auth/telegram-links': () => json({ chats }),
      [`DELETE /api/auth/telegram-links/${CHAT_B}`]: () => {
        chats = chats.filter((chat) => chat.id !== CHAT_B);
        return nothing();
      },
    });
    renderApp('/parent');
    const section = await screen.findByRole('region', { name: en.parent.telegram });
    const rows = await within(section).findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Dilfuza');
    expect(rows[0]?.textContent).toContain(en.parent.thisChat);
    expect(rows[0]?.textContent).toContain(
      en.parent.chatLine
        .replace('{{date}}', '2 November 2026, 10:00')
        .replace('{{language}}', 'Русский'),
    );
    expect(rows[1]?.textContent).toContain(en.parent.chatUnnamed);
    // Task 11.36: the phone the chat shared with the bot, none for the other.
    expect(rows[0]?.textContent).toContain('+998901234567');
    expect(rows[1]?.textContent).not.toContain('+998');
    expect(rows[1]?.textContent).not.toContain(en.parent.thisChat);
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: en.parent.unlink }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(en.parent.unlinkText);
    expect(calls.some((call) => call.route.startsWith('DELETE'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.parent.unlink }));
    await waitFor(() => {
      expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(calls.filter((call) => call.route.startsWith('DELETE'))).toHaveLength(1);
  });

  it('warns that unlinking this chat signs out here', async () => {
    fakeApi({
      'GET /api/auth/session': () => json(PARENT),
      'GET /api/auth/telegram-links': () =>
        json({
          chats: [
            {
              id: CHAT_A,
              firstName: 'Dilfuza',
              language: 'uz',
              linkedAt: '2026-11-02T05:00:00.000Z',
              phone: null,
              current: true,
            },
          ],
        }),
    });
    renderApp('/parent');
    const section = await screen.findByRole('region', { name: en.parent.telegram });
    fireEvent.click(await within(section).findByRole('button', { name: en.parent.unlink }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(en.parent.unlinkThisText);
  });

  it('says how to link when no chat is linked, and shows a failed read with a retry', async () => {
    let fail = true;
    fakeApi({
      'GET /api/auth/session': () => json(PARENT),
      'GET /api/auth/telegram-links': () =>
        fail ? refusal('internal_error', 500) : json({ chats: [] }),
    });
    renderApp('/parent');
    const section = await screen.findByRole('region', { name: en.parent.telegram });
    const retry = await within(section).findByRole('button', { name: en.problems.retry });
    fail = false;
    fireEvent.click(retry);
    await within(section).findByText(en.parent.telegramNone);
  });

  it('is not open to staff', async () => {
    fakeApi({
      'GET /api/auth/session': () =>
        json(sessionOf({ assignments: [{ role: 'teacher', branchId: NORTH.id }] })),
    });
    renderApp('/parent');
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: en.parent.title })).toBeNull();
    });
  });
});
