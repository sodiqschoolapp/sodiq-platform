import {
  PARENT_EXPORT_COLUMNS,
  type RelativeDetail,
  type RelativeListItem,
  type Role,
} from '@sodiq/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';
import { listFilter } from '@/testing/list-filters';
import { fakeApi, json, NORTH, renderApp, sessionOf, SOUTH } from '@/testing/render-app';
import {
  actionsInHeader,
  panelActionNames,
  panelActions,
  savedInPanel,
  edit,
} from '@/testing/panel';

const uid = (n: number): string => `0199f000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PATH = '/people/parents';

// All names and phones are invented. Task 2.5a, pull request #72: the
// Parents list and page (`04`, Close relatives; edge/close-relatives).
const DILFUZA: RelativeListItem = {
  id: uid(1),
  fullName: 'Dilfuza Rahimova',
  phone: '+998901112233',
  students: [
    {
      id: uid(11),
      firstName: 'Oʻtkir',
      lastName: 'Rahimov',
      uid: '2607001',
      relationship: 'mother',
      mainContact: true,
    },
  ],
  elsewhere: 1,
  phoneInvalidSince: null,
  account: null,
};

const ANVAR: RelativeListItem = {
  id: uid(2),
  fullName: 'Anvar Saidov',
  phone: null,
  students: [
    {
      id: uid(12),
      firstName: 'Zarina',
      lastName: 'Saidova',
      uid: '2507014',
      relationship: 'father',
      mainContact: false,
    },
  ],
  elsewhere: 0,
  phoneInvalidSince: null,
  account: null,
};

const detailOf = (row: RelativeListItem, fields: Partial<RelativeDetail> = {}): RelativeDetail => ({
  ...row,
  extraPhones: [],
  samePerson: null,
  samePersonElsewhere: false,
  identity: { workplace: 'Toshkent shahar shifoxonasi', email: 'd.rahimova@example.uz' },
  identityHidden: false,
  canEdit: true,
  ...fields,
});

const sessionAs = (role: Role, language: 'en' | 'ru' = 'en') => ({
  ...sessionOf({
    assignments: [{ role, branchId: role === 'super_admin' ? null : NORTH.id }],
    branches: [NORTH, SOUTH],
  }),
  language,
});

function openList(
  role: Role,
  extra: Record<string, (body: unknown) => Response> = {},
  language: 'en' | 'ru' = 'en',
  detail: Partial<RelativeDetail> = {},
) {
  const editor = role === 'academic_vice_principal' || role === 'super_admin';
  return fakeApi({
    'GET /api/auth/session': () => json(sessionAs(role, language)),
    'GET /api/people/relatives': () =>
      // Task 3.6a (decision 7 of pull request #118): every reader of the
      // list searches by phone, the Principal included.
      json({
        relatives: [ANVAR, DILFUZA],
        searchesPhone: true,
        canEdit: editor,
        familyAccountsSwitched: null,
      }),
    [`GET /api/people/relatives/${DILFUZA.id}`]: () => json(detailOf(DILFUZA, detail)),
    ...extra,
  });
}

const rowsDrawn = (): string[][] =>
  [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
  );

const search = (text: string) => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
};

describe('the Parents list', () => {
  it('lists the relatives of the branch with the main phone and the count elsewhere', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await screen.findByRole('heading', { name: en.people.relatives.title });
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(rowsDrawn()).toEqual([
      // Task 11.39: the account and Telegram columns, empty for a row the server answered without them.
      ['Anvar Saidov', en.people.relatives.noPhone, 'Saidova Zarina', '', '', ''],
      // The phone grouped (finding 24).
      ['Dilfuza Rahimova', '+998 90 111 22 33', 'Rahimov Oʻtkir', '1', '', ''],
    ]);
  });

  it('finds a relative by a spelling of the name, and by the phone for the Academic Vice Principal', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    search('Дилфуза');
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
    search('1112233');
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
    // Typed as it is shown, with spaces (finding 24).
    search('90 111 22 33');
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
  });

  it('searches the phone for the Principal (task 3.6a, decision 7)', async () => {
    openList('principal');
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    search('90 111 22 33');
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
  });

  it('leaves the phone out of the search when the server says the reader may not', async () => {
    openList('principal', {
      'GET /api/people/relatives': () =>
        json({
          relatives: [ANVAR, DILFUZA],
          searchesPhone: false,
          canEdit: false,
          familyAccountsSwitched: null,
        }),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    search('1112233');
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(0);
    });
  });

  it('asks the server for the relatives with no valid phone (task 2.5b-1)', async () => {
    const lost = { ...ANVAR, phoneInvalidSince: '2026-10-01T07:00:00.000Z' };
    const calls = openList('academic_vice_principal', {
      'GET /api/people/relatives': () =>
        json({
          relatives: [ANVAR, DILFUZA, lost].slice(2),
          searchesPhone: true,
          canEdit: true,
          familyAccountsSwitched: null,
        }),
    });
    renderApp(`${PATH}?f=%7B%22phone%22%3A%22no_valid_phone%22%7D`);
    await waitFor(() => {
      expect(rowsDrawn()).toEqual([
        ['Anvar Saidov', en.people.relatives.noValidPhone, 'Saidova Zarina', '', '', ''],
      ]);
    });
    expect(
      calls.some(
        (call) =>
          call.route === 'GET /api/people/relatives' && call.query === '?filter=no_valid_phone',
      ),
    ).toBe(true);
  });

  it('speaks Russian', async () => {
    openList('academic_vice_principal', {}, 'ru');
    renderApp(PATH, 'ru');
    expect(await screen.findByRole('heading', { name: ru.people.relatives.title })).toBeDefined();
    await waitFor(() => {
      expect(rowsDrawn()[0]?.[1]).toBe(ru.people.relatives.noPhone);
    });
  });
});

describe('the page of a relative', () => {
  const openPanel = async () => {
    fireEvent.click(await screen.findByText('Dilfuza Rahimova', { selector: 'button' }));
    return screen.findByRole('complementary', { name: 'Dilfuza Rahimova' });
  };

  it('shows the students of the branch and the count of the others', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    const panel = await openPanel();
    expect(await within(panel).findByRole('link', { name: 'Rahimov Oʻtkir' })).toBeDefined();
    expect(
      within(panel).getByText(en.people.relatives.elsewhereCount_one.replace('{{count}}', '1')),
    ).toBeDefined();
  });

  it('saves the record and names the holder of a phone it refuses', async () => {
    const calls = openList('academic_vice_principal', {
      [`PATCH /api/people/relatives/${DILFUZA.id}`]: () =>
        Response.json(
          {
            error: {
              code: 'relative_phone_taken',
              message: 'x',
              requestId: 'r',
              details: [
                {
                  path: 'phone',
                  code: 'already_exists',
                  message: 'x',
                  holder: { fullName: 'Shoira Nazarova', students: 2 },
                },
              ],
            },
          },
          { status: 409 },
        ),
    });
    renderApp(PATH);
    const panel = await openPanel();
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    fireEvent.change(within(form).getByLabelText(en.people.relatives.phone), {
      target: { value: '+998 90 444 55 66' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.startsWith('PATCH'))).toBe(true);
    });
    expect(calls.find((call) => call.route.startsWith('PATCH'))?.body).toEqual({
      fullName: 'Dilfuza Rahimova',
      phone: '+998904445566',
      workplace: 'Toshkent shahar shifoxonasi',
      email: 'd.rahimova@example.uz',
      extraPhones: [],
    });
    expect(
      await within(form).findByText(
        en.people.relatives.takenBy_other
          .replace('{{name}}', 'Shoira Nazarova')
          .replace('{{count}}', '2'),
      ),
    ).toBeDefined();
  });

  it('warns that a foreign number cannot receive SMS (answer 24)', async () => {
    openList('academic_vice_principal');
    renderApp(PATH);
    const panel = await openPanel();
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    fireEvent.change(within(form).getByLabelText(en.people.relatives.phone), {
      target: { value: '+79161234567' },
    });
    expect(await within(form).findByText(en.people.relatives.noSms)).toBeDefined();
  });

  // Task 2.7c-2b-2b: the panel reads first; Edit at the bottom opens the record's form.
  it('reads first, with Edit last in the panel, and closes the form on Cancel without a call', async () => {
    const calls = openList('academic_vice_principal');
    renderApp(PATH);
    const panel = await openPanel();
    await within(panel).findByText(en.people.relatives.phone, { selector: 'dt' });
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(panelActionNames(panel)).toEqual([en.form.edit]);
    expect(actionsInHeader(panel)).toBe(true);
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    expect(panelActions(panel)).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: en.form.cancel }));
    await waitFor(() => {
      expect(within(panel).queryByRole('form')).toBeNull();
    });
    expect(calls.some((call) => call.route.startsWith('PATCH'))).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('button', { name: en.form.edit }),
      );
    });
  });

  it('closes the form after a save with "Saved." and the focus on Edit', async () => {
    const calls = openList('academic_vice_principal', {
      [`PATCH /api/people/relatives/${DILFUZA.id}`]: () =>
        json(detailOf(DILFUZA, { fullName: 'Dilfuza Rahimova-Karimova' })),
    });
    renderApp(PATH);
    const panel = await openPanel();
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    fireEvent.change(within(form).getByLabelText(en.people.relatives.fullNameField), {
      target: { value: 'Dilfuza Rahimova-Karimova' },
    });
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await savedInPanel(panel);
    expect(within(panel).queryByRole('form')).toBeNull();
    expect(calls.find((call) => call.route.startsWith('PATCH'))?.body).toMatchObject({
      fullName: 'Dilfuza Rahimova-Karimova',
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(panel).getByRole('button', { name: en.form.edit }),
      );
    });
  });

  it('hides workplace and email from the Principal behind a show', async () => {
    const calls = openList(
      'principal',
      {
        [`POST /api/people/relatives/${DILFUZA.id}/show`]: () =>
          json({ workplace: 'Toshkent shahar shifoxonasi', email: 'd.rahimova@example.uz' }),
      },
      'en',
      { identity: null, identityHidden: true, canEdit: false },
    );
    renderApp(PATH);
    const panel = await openPanel();
    expect(await within(panel).findAllByText(en.people.relatives.hidden)).toHaveLength(2);
    expect(within(panel).queryByRole('form')).toBeNull();
    // No Edit and no opener for a reader who may not edit (task 2.7c-2b-2b).
    expect(panelActions(panel)).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: en.people.relatives.show }));
    expect(await within(panel).findByText('d.rahimova@example.uz')).toBeDefined();
    expect(calls.some((call) => call.route.endsWith('/show'))).toBe(true);
  });

  describe('a phone refused as taken (task 2.5b-1)', () => {
    const takenAnswer = (mergeable: boolean) => () =>
      Response.json(
        {
          error: {
            code: 'relative_phone_taken',
            message: 'x',
            requestId: 'r',
            details: [
              {
                path: 'phone',
                code: 'already_exists',
                message: 'x',
                holder: { fullName: 'Shoira Nazarova', students: 2 },
                mergeable,
              },
            ],
          },
        },
        { status: 409 },
      );

    const refuse = async () => {
      const panel = await openPanel();
      const form = await edit(
        panel,
        en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
      );
      fireEvent.change(within(form).getByLabelText(en.people.relatives.phone), {
        target: { value: '+998 90 444 55 66' },
      });
      fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
      return within(panel).findByRole('region', { name: en.people.relatives.takenTitle });
    };

    it('merges the two records with the name and phone chosen, after a confirmation', async () => {
      const calls = openList('academic_vice_principal', {
        [`PATCH /api/people/relatives/${DILFUZA.id}`]: takenAnswer(true),
        'POST /api/people/relatives/phone-match': () =>
          json({
            staff: null,
            staffElsewhere: false,
            holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
          }),
        [`POST /api/people/relatives/${DILFUZA.id}/merge`]: () => json(detailOf(DILFUZA)),
      });
      renderApp(PATH);
      const choices = await refuse();
      fireEvent.click(
        within(choices).getByRole('button', {
          name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
        }),
      );
      fireEvent.change(within(choices).getByLabelText(en.people.relatives.mergeName), {
        target: { value: 'other' },
      });
      fireEvent.click(within(choices).getByRole('button', { name: en.people.relatives.merge }));
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('Shoira Nazarova')).toBeDefined();
      fireEvent.click(within(dialog).getByRole('button', { name: en.people.relatives.merge }));
      await waitFor(() => {
        expect(calls.some((call) => call.route.endsWith('/merge'))).toBe(true);
      });
      expect(calls.find((call) => call.route.endsWith('/merge'))?.body).toEqual({
        otherId: uid(3),
        thisPhone: '+998901112233',
        otherPhone: '+998904445566',
        phoneOf: 'this',
        nameOf: 'other',
      });
      // This record stays: the merge saved the phone, so its form closes (task 2.7c-2b-2b).
      const panel = screen.getByRole('complementary', { name: 'Dilfuza Rahimova' });
      await savedInPanel(panel);
      expect(within(panel).queryByRole('form')).toBeNull();
    });

    // The owner's answer of 16 October 2026 (task 3.6b-1, decision 5): a phone
    // that is also a staff member's is never handed to another person.
    it.each([
      [
        'of the branch',
        { staff: { fullName: 'Karimov Bahodir Akmalovich', email: null }, staffElsewhere: false },
      ],
      ['of another branch', { staff: null, staffElsewhere: true }],
    ] as const)(
      'offers no "new owner" for a phone that is also the phone of a staff member %s',
      async (_, staff) => {
        openList('academic_vice_principal', {
          [`PATCH /api/people/relatives/${DILFUZA.id}`]: takenAnswer(true),
          'POST /api/people/relatives/phone-match': () =>
            json({
              ...staff,
              holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
            }),
        });
        renderApp(PATH);
        const choices = await refuse();
        expect(await within(choices).findByText(en.people.relatives.newOwnerStaff)).toBeDefined();
        expect(
          within(choices).queryByRole('button', { name: en.people.relatives.newOwner }),
        ).toBeNull();
        expect(
          within(choices).getByRole('button', {
            name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
          }),
        ).toBeDefined();
      },
    );

    it('keeps the record form\'s Save as the one primary, and closes the form with "Saved." after "Give the number"', async () => {
      let patches = 0;
      const calls = openList('academic_vice_principal', {
        [`PATCH /api/people/relatives/${DILFUZA.id}`]: () => {
          patches += 1;
          return patches === 1 ? takenAnswer(true)() : json(detailOf(DILFUZA));
        },
        'POST /api/people/relatives/phone-match': () =>
          json({
            staff: null,
            staffElsewhere: false,
            holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
          }),
      });
      renderApp(PATH);
      const choices = await refuse();
      const panel = screen.getByRole('complementary', { name: 'Dilfuza Rahimova' });
      const primaries = () =>
        [...panel.querySelectorAll('[data-slot="button"][data-variant="default"]')].map(
          (button) => button.textContent,
        );
      fireEvent.click(
        within(choices).getByRole('button', {
          name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
        }),
      );
      expect(
        within(choices)
          .getByRole('button', { name: en.people.relatives.merge })
          .getAttribute('data-variant'),
      ).toBe('destructive');
      expect(primaries()).toEqual([en.form.save]);
      fireEvent.click(
        await within(choices).findByRole('button', { name: en.people.relatives.newOwner }),
      );
      fireEvent.click(
        within(choices).getByLabelText(
          en.people.relatives.previousUnknown.replace('{{name}}', 'Shoira Nazarova'),
        ),
      );
      const give = within(choices).getByRole('button', { name: en.people.relatives.giveNumber });
      expect(give.getAttribute('data-variant')).toBe('secondary');
      expect(primaries()).toEqual([en.form.save]);
      // One "Cancel" only: the choices close with words of their own.
      expect(within(panel).getAllByRole('button', { name: en.form.cancel })).toHaveLength(1);
      fireEvent.click(give);
      await savedInPanel(panel);
      expect(within(panel).queryByRole('form')).toBeNull();
      expect(calls.filter((call) => call.route.startsWith('PATCH'))).toHaveLength(2);
    });

    it('opens the record that stays when it is the other one', async () => {
      const shoira = {
        ...DILFUZA,
        id: uid(3),
        fullName: 'Shoira Nazarova',
        phone: '+998904445566',
      };
      let mergedNow = false;
      openList('academic_vice_principal', {
        [`PATCH /api/people/relatives/${DILFUZA.id}`]: takenAnswer(true),
        'POST /api/people/relatives/phone-match': () =>
          json({
            staff: null,
            staffElsewhere: false,
            holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
          }),
        [`POST /api/people/relatives/${DILFUZA.id}/merge`]: () => {
          mergedNow = true;
          return json(detailOf(shoira));
        },
        [`GET /api/people/relatives/${uid(3)}`]: () => json(detailOf(shoira)),
        // After the merge the list holds the record that stays.
        'GET /api/people/relatives': () =>
          json({
            relatives: mergedNow ? [ANVAR, shoira] : [ANVAR, DILFUZA],
            searchesPhone: true,
            canEdit: true,
            familyAccountsSwitched: null,
          }),
      });
      const shell = renderApp(PATH);
      const choices = await refuse();
      fireEvent.click(
        within(choices).getByRole('button', {
          name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
        }),
      );
      fireEvent.change(within(choices).getByLabelText(en.people.relatives.mergePhone), {
        target: { value: 'other' },
      });
      fireEvent.click(within(choices).getByRole('button', { name: en.people.relatives.merge }));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialog).getByRole('button', { name: en.people.relatives.merge }));
      await waitFor(() => {
        expect(shell.router.state.location.search).toMatchObject({ open: uid(3) });
      });
      expect(await screen.findByRole('complementary', { name: 'Shoira Nazarova' })).toBeDefined();
    });

    it('offers no merge when the holder may not be merged, and gives the number a new owner', async () => {
      const calls = openList('academic_vice_principal', {
        [`PATCH /api/people/relatives/${DILFUZA.id}`]: takenAnswer(false),
        'POST /api/people/relatives/phone-match': () =>
          json({
            staff: null,
            staffElsewhere: false,
            holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
          }),
      });
      renderApp(PATH);
      const choices = await refuse();
      expect(
        within(choices).queryByRole('button', {
          name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
        }),
      ).toBeNull();
      fireEvent.click(
        await within(choices).findByRole('button', { name: en.people.relatives.newOwner }),
      );
      fireEvent.click(
        within(choices).getByLabelText(
          en.people.relatives.previousUnknown.replace('{{name}}', 'Shoira Nazarova'),
        ),
      );
      fireEvent.click(
        within(choices).getByRole('button', { name: en.people.relatives.giveNumber }),
      );
      await waitFor(() => {
        expect(calls.filter((call) => call.route.startsWith('PATCH'))).toHaveLength(2);
      });
      expect(calls.filter((call) => call.route.startsWith('PATCH'))[1]?.body).toEqual({
        fullName: 'Dilfuza Rahimova',
        phone: '+998904445566',
        workplace: 'Toshkent shahar shifoxonasi',
        email: 'd.rahimova@example.uz',
        extraPhones: [],
        newOwner: { previousId: uid(3), previousPhone: null },
      });
    });

    // Issue #39, hand test of 13 October 2026, finding 28 (task 2.7b-2, decision
    // 9): Cancel leaves the choice, not the edit.
    describe('Cancel in the choices', () => {
      const routes = () => ({
        [`PATCH /api/people/relatives/${DILFUZA.id}`]: takenAnswer(true),
        'POST /api/people/relatives/phone-match': () =>
          json({
            staff: null,
            staffElsewhere: false,
            holder: { id: uid(3), fullName: 'Shoira Nazarova', students: 2 },
          }),
      });
      const cancel = (choices: HTMLElement) => {
        fireEvent.click(
          within(choices).getByRole('button', { name: en.people.relatives.closeChoices }),
        );
      };
      const closed = async () => {
        await waitFor(() => {
          expect(screen.queryByRole('region', { name: en.people.relatives.takenTitle })).toBeNull();
        });
        // The phone typed into the edit stays as it is.
        const panel = screen.getByRole('complementary', { name: 'Dilfuza Rahimova' });
        const form = within(panel).getAllByRole('form')[0] as HTMLElement;
        expect(within(form).getByLabelText<HTMLInputElement>(en.people.relatives.phone).value).toBe(
          '+998 90 444 55 66',
        );
      };

      it('closes the choices before one is chosen, and sends nothing', async () => {
        const calls = openList('academic_vice_principal', routes());
        renderApp(PATH);
        cancel(await refuse());
        await closed();
        expect(calls.filter((call) => call.route.startsWith('PATCH'))).toHaveLength(1);
        expect(calls.some((call) => call.route.endsWith('/merge'))).toBe(false);
      });

      it('closes the merge view and sends nothing', async () => {
        const calls = openList('academic_vice_principal', routes());
        renderApp(PATH);
        const choices = await refuse();
        fireEvent.click(
          within(choices).getByRole('button', {
            name: en.people.relatives.mergeWith.replace('{{name}}', 'Shoira Nazarova'),
          }),
        );
        cancel(choices);
        await closed();
        expect(calls.some((call) => call.route.endsWith('/merge'))).toBe(false);
      });

      it('closes the new owner view at once with nothing typed', async () => {
        openList('academic_vice_principal', routes());
        renderApp(PATH);
        const choices = await refuse();
        fireEvent.click(
          await within(choices).findByRole('button', { name: en.people.relatives.newOwner }),
        );
        cancel(choices);
        expect(screen.queryByRole('alertdialog')).toBeNull();
        await closed();
      });

      it('asks before dropping a typed previous phone, and keeps it when the person stays', async () => {
        const calls = openList('academic_vice_principal', routes());
        renderApp(PATH);
        const choices = await refuse();
        fireEvent.click(
          await within(choices).findByRole('button', { name: en.people.relatives.newOwner }),
        );
        const previous = within(choices).getByLabelText<HTMLInputElement>(
          en.people.relatives.previousPhone.replace('{{name}}', 'Shoira Nazarova'),
        );
        fireEvent.change(previous, { target: { value: '+998 90 777 88 99' } });

        cancel(choices);
        let dialog = await screen.findByRole('alertdialog', { name: en.unsent.leaveTitle });
        fireEvent.click(within(dialog).getByRole('button', { name: en.unsent.stay }));
        await waitFor(() => {
          expect(screen.queryByRole('alertdialog')).toBeNull();
        });
        expect(previous.value).toBe('+998 90 777 88 99');

        cancel(choices);
        dialog = await screen.findByRole('alertdialog', { name: en.unsent.leaveTitle });
        fireEvent.click(within(dialog).getByRole('button', { name: en.unsent.leave }));
        await closed();
        expect(calls.filter((call) => call.route.startsWith('PATCH'))).toHaveLength(1);
      });
    });

    it('shows "no valid phone" with its date on the page', async () => {
      openList('academic_vice_principal', {}, 'en', {
        phone: null,
        phoneInvalidSince: '2026-10-01T07:00:00.000Z',
      });
      renderApp(PATH);
      const panel = await openPanel();
      expect(
        await within(panel).findByText(
          en.people.relatives.noValidPhoneSince.replace('{{date}}', '1 Oct 2026'),
        ),
      ).toBeDefined();
    });
  });
});

// Task 2.5b-2 (edge/close-relatives, rows 5 and 8): the extra phones and the
// mark "same person". All names and phones are invented.
describe('the extra phones and the same person of a relative', () => {
  const BAHODIR = {
    id: uid(60),
    staffId: 'S-260012',
    firstName: 'Bahodir',
    lastName: 'Karimov',
    fatherName: null,
    categories: ['teacher' as const],
    branches: [{ branchId: NORTH.id, name: 'North', main: true }],
    divisions: [],
    subjects: [],
    languages: [],
    phone: '+998907770011',
    status: 'active' as const,
    planned: null,
    photoId: null,
  };
  const SAME = { staffId: BAHODIR.id, name: 'Karimov Bahodir', staffNumber: 'S-260012' };

  const openPanel = async () => {
    fireEvent.click(await screen.findByText('Dilfuza Rahimova', { selector: 'button' }));
    return screen.findByRole('complementary', { name: 'Dilfuza Rahimova' });
  };

  /** The value under a term of the panel. */
  const valueOf = async (panel: HTMLElement, term: string) =>
    (await within(panel).findByText(term, { selector: 'dt' })).nextElementSibling?.textContent;

  it('shows the extra phones under the main phone', async () => {
    openList('principal', {}, 'en', {
      extraPhones: ['+998935556677', '+79161234567'],
      canEdit: false,
    });
    renderApp(PATH);
    const panel = await openPanel();
    // Grouped when Uzbek, a foreign number as stored (finding 24, decision 4).
    expect(await valueOf(panel, en.people.relatives.phone)).toBe('+998 90 111 22 33');
    expect(await valueOf(panel, en.people.relatives.extraPhones)).toBe(
      '+998 93 555 66 77, +79161234567',
    );
  });

  it('adds and removes extra phones, at most three, warns of SMS, and sends the whole list', async () => {
    const calls = openList('academic_vice_principal', {
      [`PATCH /api/people/relatives/${DILFUZA.id}`]: () =>
        json(detailOf(DILFUZA, { extraPhones: ['+998935556677'] })),
    });
    renderApp(PATH);
    const panel = await openPanel();
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    const add = () => {
      fireEvent.click(
        within(form).getByRole('button', { name: en.people.relatives.addExtraPhone }),
      );
    };
    const extra = (n: number) =>
      within(form).getByLabelText<HTMLInputElement>(
        en.people.relatives.extraPhone.replace('{{n}}', String(n)),
      );
    add();
    add();
    add();
    // Three at most: the button is gone.
    expect(
      within(form).queryByRole('button', { name: en.people.relatives.addExtraPhone }),
    ).toBeNull();
    // The country code is offered, as on the main phone.
    expect(extra(1).value).toBe('+998 ');
    fireEvent.change(extra(1), { target: { value: '+79161234567' } });
    fireEvent.change(extra(2), { target: { value: '+998 93 555 66 77' } });
    fireEvent.change(extra(3), { target: { value: '+998 93 555 66 77' } });
    expect(await within(form).findByText(en.people.relatives.noSms)).toBeDefined();
    expect(within(form).getByText(en.people.relatives.extraPhoneTwice)).toBeDefined();
    // Nothing is sent while a phone is given twice.
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    fireEvent.click(
      within(form).getByRole('button', {
        name: en.people.relatives.removeExtraPhone.replace('{{n}}', '3'),
      }),
    );
    fireEvent.click(
      within(form).getByRole('button', {
        name: en.people.relatives.removeExtraPhone.replace('{{n}}', '1'),
      }),
    );
    // The second moved up.
    expect(extra(1).value).toBe('+998 93 555 66 77');
    expect(
      within(form).queryByLabelText(en.people.relatives.extraPhone.replace('{{n}}', '2')),
    ).toBeNull();
    expect(calls.some((call) => call.route.startsWith('PATCH'))).toBe(false);
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.some((call) => call.route.startsWith('PATCH'))).toBe(true);
    });
    expect(calls.find((call) => call.route.startsWith('PATCH'))?.body).toEqual({
      fullName: 'Dilfuza Rahimova',
      phone: '+998901112233',
      workplace: 'Toshkent shahar shifoxonasi',
      email: 'd.rahimova@example.uz',
      extraPhones: ['+998935556677'],
    });
  });

  it('sends the extra phones it opened with, and none once all are removed', async () => {
    const calls = openList(
      'academic_vice_principal',
      { [`PATCH /api/people/relatives/${DILFUZA.id}`]: () => json(detailOf(DILFUZA)) },
      'en',
      { extraPhones: ['+998935556677'] },
    );
    renderApp(PATH);
    const panel = await openPanel();
    const form = await edit(
      panel,
      en.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
    );
    expect(
      within(form).getByLabelText<HTMLInputElement>(
        en.people.relatives.extraPhone.replace('{{n}}', '1'),
      ).value,
    ).toBe('+998 93 555 66 77');
    fireEvent.click(
      within(form).getByRole('button', {
        name: en.people.relatives.removeExtraPhone.replace('{{n}}', '1'),
      }),
    );
    fireEvent.click(within(form).getByRole('button', { name: en.form.save }));
    await waitFor(() => {
      expect(calls.find((call) => call.route.startsWith('PATCH'))?.body).toMatchObject({
        extraPhones: [],
      });
    });
  });

  it('names the staff member marked as the same person, with a link to the staff panel', async () => {
    openList('academic_vice_principal', {}, 'en', { samePerson: SAME });
    const shell = renderApp(PATH);
    const panel = await openPanel();
    const section = await within(panel).findByRole('region', {
      name: en.people.relatives.sameTitle,
    });
    expect(
      within(section).getByText(en.people.relatives.staffIdOf.replace('{{staffId}}', 'S-260012')),
    ).toBeDefined();
    fireEvent.click(within(section).getByRole('link', { name: 'Karimov Bahodir' }));
    await waitFor(() => {
      expect(shell.router.state.location.pathname).toBe('/people/staff');
    });
    expect(shell.router.state.location.search).toMatchObject({ open: BAHODIR.id });
  });

  // Task 3.6b-1 (decision 3): the mark is read from the phones; nobody sets
  // or removes it, so the section has no action for any reader.
  it.each(['academic_vice_principal', 'principal'] as const)(
    'shows the mark with no action to the %s',
    async (role) => {
      openList(role, {}, 'en', { samePerson: SAME, canEdit: role === 'academic_vice_principal' });
      renderApp(PATH);
      const panel = await openPanel();
      const section = await within(panel).findByRole('region', {
        name: en.people.relatives.sameTitle,
      });
      expect(within(section).getByRole('link', { name: 'Karimov Bahodir' })).toBeDefined();
      expect(within(section).queryAllByRole('button')).toEqual([]);
    },
  );

  it('says "a staff member of another branch" with no name and no link', async () => {
    openList('academic_vice_principal', {}, 'en', { samePerson: null, samePersonElsewhere: true });
    renderApp(PATH);
    const panel = await openPanel();
    const section = await within(panel).findByRole('region', {
      name: en.people.relatives.sameTitle,
    });
    expect(within(section).getByText(en.people.relatives.sameElsewhere)).toBeDefined();
    expect(within(section).queryByRole('link')).toBeNull();
    expect(within(section).queryAllByRole('button')).toEqual([]);
  });

  it('leaves the section out for a relative who is no staff member, also for an editor', async () => {
    openList('academic_vice_principal', {}, 'en', {});
    renderApp(PATH);
    const panel = await openPanel();
    await within(panel).findByText(en.people.relatives.phone, { selector: 'dt' });
    expect(within(panel).queryByRole('region', { name: en.people.relatives.sameTitle })).toBeNull();
  });

  it('speaks Russian', async () => {
    openList('academic_vice_principal', {}, 'ru', {
      samePerson: SAME,
      extraPhones: ['+998935556677'],
    });
    renderApp(PATH, 'ru');
    const panel = await openPanel();
    const section = await within(panel).findByRole('region', {
      name: ru.people.relatives.sameTitle,
    });
    expect(
      within(section).getByText(ru.people.relatives.staffIdOf.replace('{{staffId}}', 'S-260012')),
    ).toBeDefined();
    expect(await valueOf(panel, ru.people.relatives.extraPhones)).toBe('+998 93 555 66 77');
    const form = await edit(
      panel,
      ru.people.relatives.formLabel.replace('{{name}}', 'Dilfuza Rahimova'),
      ru.form.edit,
    );
    expect(
      within(form).getByLabelText(ru.people.relatives.extraPhone.replace('{{n}}', '1')),
    ).toBeDefined();
  });
});

// Task 2.6a, pull request #75: "History" on the panel of a parent.
describe('the History link of a parent', () => {
  it('opens the log about the parent for the Principal', async () => {
    openList('principal');
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Dilfuza Rahimova', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Dilfuza Rahimova' });
    const link = await within(panel).findByRole('link', { name: en.audit.history });
    expect(link.getAttribute('href')).toBe(`/audit?person=relative%3A${DILFUZA.id}`);
  });
});

// Task 2.6b, pull request #76: "Personal data report" on the panel, for the
// Super Admin only (decision 3).
describe('the personal data report link of a parent', () => {
  it('opens the report of the parent for the Super Admin', async () => {
    openList('super_admin');
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Dilfuza Rahimova', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Dilfuza Rahimova' });
    const link = await within(panel).findByRole('link', { name: en.people.report.link });
    expect(link.getAttribute('href')).toBe(`/people/report/relative/${DILFUZA.id}`);
  });

  it('is not shown to the Principal', async () => {
    openList('principal');
    renderApp(PATH);
    fireEvent.click(await screen.findByText('Dilfuza Rahimova', { selector: 'button' }));
    const panel = await screen.findByRole('complementary', { name: 'Dilfuza Rahimova' });
    await within(panel).findByRole('link', { name: en.audit.history });
    expect(within(panel).queryByRole('link', { name: en.people.report.link })).toBeNull();
  });
});

// Task 11.39 (`04`, Finding relatives; `edge/close-relatives`, the switch row): the family
// account's state and Telegram, their filters and the file, for the readers of Parent accounts;
// the link to the switch hidden once it is made.
describe('the family accounts on the Parents list', () => {
  const WAITING: RelativeListItem = {
    ...DILFUZA,
    account: { state: 'waiting', resetAt: null, telegram: false },
  };
  const CHOSEN: RelativeListItem = {
    ...ANVAR,
    account: { state: 'chosen', resetAt: null, telegram: true },
  };
  const answer = (switched: boolean | null) =>
    json({
      relatives: [CHOSEN, WAITING],
      searchesPhone: true,
      canEdit: true,
      familyAccountsSwitched: switched,
    });

  it('shows the account and Telegram, and asks the server for each filter', async () => {
    const calls = openList('academic_vice_principal', {
      'GET /api/people/relatives': () => answer(null),
    });
    renderApp(PATH);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(rowsDrawn()).toEqual([
      [
        'Anvar Saidov',
        en.people.relatives.noPhone,
        'Saidova Zarina',
        '',
        en.people.relatives.accountStates.chosen,
        en.people.relatives.telegramLinked,
      ],
      [
        'Dilfuza Rahimova',
        '+998 90 111 22 33',
        'Rahimov Oʻtkir',
        '1',
        en.people.relatives.accountStates.waiting,
        en.people.relatives.telegramNotLinked,
      ],
    ]);
    fireEvent.change(listFilter(en.people.relatives.account), {
      target: { value: 'waiting' },
    });
    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.route === 'GET /api/people/relatives' && call.query === '?account=waiting',
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
    fireEvent.change(listFilter(en.people.relatives.telegram), {
      target: { value: 'linked' },
    });
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.route === 'GET /api/people/relatives' &&
            call.query === '?account=waiting&telegram=linked',
        ),
      ).toBe(true);
    });
  });

  it('gives the Principal neither the columns, the filters nor the file', async () => {
    const calls = openList('principal');
    renderApp(`${PATH}?f=%7B%22account%22%3A%22waiting%22%7D`);
    await waitFor(() => {
      expect(rowsDrawn()).toHaveLength(2);
    });
    expect(rowsDrawn()[0]).toHaveLength(4);
    expect(screen.queryByLabelText(en.people.relatives.account, { selector: 'select' })).toBeNull();
    expect(
      screen.queryByLabelText(en.people.relatives.telegram, { selector: 'select' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: en.list.export })).toBeNull();
    // An address with the filter sends nothing of it for a reader who may not.
    expect(
      calls.filter((call) => call.route === 'GET /api/people/relatives').map((call) => call.query),
    ).not.toContain('?account=waiting');
  });

  it('exports the rows with the filters of the list', async () => {
    class FileUrl extends URL {
      static override createObjectURL = (): string => 'blob:file';
      static override revokeObjectURL = (): void => undefined;
    }
    vi.stubGlobal('URL', FileUrl);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const calls = openList('academic_vice_principal', {
      'GET /api/people/relatives': () => answer(null),
      'POST /api/people/relatives/export': () =>
        new Response(new Blob(['PK']), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'X-Export-Columns': PARENT_EXPORT_COLUMNS.join(','),
          },
        }),
    });
    renderApp(`${PATH}?f=%7B%22account%22%3A%22waiting%22%7D`);
    await waitFor(() => {
      expect(rowsDrawn().map((row) => row[0])).toEqual(['Dilfuza Rahimova']);
    });
    fireEvent.click(screen.getByRole('button', { name: en.list.export }));
    await waitFor(() => {
      expect(calls.some((call) => call.route === 'POST /api/people/relatives/export')).toBe(true);
    });
    const sent = calls.find((call) => call.route === 'POST /api/people/relatives/export')?.body as {
      ids: string[];
      columns: string[];
      filters: Record<string, string>;
    };
    expect(sent.ids).toEqual([DILFUZA.id]);
    expect(sent.columns).toEqual([...PARENT_EXPORT_COLUMNS]);
    expect(sent.filters).toEqual({ account: 'waiting' });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the link to the switch before it is made, and hides it after', async () => {
    for (const [switched, shown] of [
      [false, true],
      [true, false],
    ] as const) {
      openList('super_admin', { 'GET /api/people/relatives': () => answer(switched) });
      renderApp(PATH);
      await waitFor(() => {
        expect(rowsDrawn()).toHaveLength(2);
      });
      expect(
        screen.queryByRole('link', { name: new RegExp(en.people.familySwitch.link) }) !== null,
      ).toBe(shown);
      cleanup();
    }
  });
});
