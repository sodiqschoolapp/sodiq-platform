import {
  phoneLeftEmpty,
  phoneText,
  DEFAULT_PHONE_PREFIX,
  RELATIONSHIPS,
  relativeLinkEditSchema,
  relativeLinkInputSchema,
  relativePhoneSchema,
  studentRelativesSchema,
  type RelativeHolder,
  type RelativeLinkEdit,
  type RelativeLinkInput,
  type RelativeMatch,
  type StudentRelative,
  type StudentRelatives,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { CHECKED, CheckboxField, Field, PhoneField, SelectField } from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { useRecordForm } from '@/components/form/use-record-form';
import { EmptyState, ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { asFormSchema } from './form-schema';
import {
  invalidateRelatives,
  phoneMatch,
  responsiblePreviewQuery,
  studentRelativesQuery,
} from './people-api';
import { ChangeResponsible } from './change-responsible';
import { RelativeFinder, SameNameQuestion, type Typed } from './relative-finder';
import {
  extraPhoneIssueField,
  extraPhonesInitial,
  extraPhonesTyped,
  ExtraPhonesField,
  NEW_OWNER,
  NoticesField,
  OwnerChoice,
  phoneHolderOf,
  SAME_PERSON,
  smsWarning,
  type ExtraPhoneFields,
  linkingFound,
  fromStaff,
  newRelativeDetails,
  staffMatchOf,
  StaffPhoneNote,
  usePhoneLookup,
  type StaffMatch,
} from './relative-form';
import { SECTION_TITLE } from '@/components/ui/control';
import { requiredOf } from '@/components/form/use-record-form';
import { filledOnPage } from '@/components/form/page-checks';

import type { PanelEditing } from '@/components/list/use-panel-editing';

/**
 * The unlink of the main contact names the next one: the route takes none
 * (`relativeUnlinkSchema`), but this form, drawn only when one must be
 * named, refuses it empty (`chooseMainFirst`), so it is marked (task 11.18,
 * decision 2).
 */
const NEW_MAIN_PAGE = filledOnPage(['newMain']);

type AddField =
  | 'owner'
  | 'previousPhone'
  | 'previousUnknown'
  | 'phone'
  | 'fullName'
  | 'workplace'
  | 'email'
  | 'relationship'
  | 'mainContact'
  | 'portalAccess'
  | 'receivesNotices'
  | 'extraCount'
  | 'extra1'
  | 'extra2'
  | 'extra3';

/** The extra phones of a new relative (task 2.5b-2). */
const EXTRA_FIELDS: ExtraPhoneFields<'extraCount' | 'extra1' | 'extra2' | 'extra3'> = {
  count: 'extraCount',
  phones: ['extra1', 'extra2', 'extra3'],
};

type LinkField = 'relationship' | 'mainContact' | 'portalAccess' | 'receivesNotices';

const ADD_SCHEMA = asFormSchema<RelativeLinkInput>(relativeLinkInputSchema, (path) => {
  const extra = extraPhoneIssueField(path, EXTRA_FIELDS);
  if (extra !== undefined) {
    return [extra];
  }
  const last = path[path.length - 1];
  return [typeof last === 'string' ? last : 'phone'];
});
const LINK_SCHEMA = asFormSchema<RelativeLinkEdit>(relativeLinkEditSchema, (path) => [...path]);
const FOUND_SCHEMA = asFormSchema<RelativeLinkInput>(relativeLinkInputSchema, (path) => {
  const last = path[path.length - 1];
  return [typeof last === 'string' ? last : 'relationship'];
});

const checked = (on: boolean) => (on ? CHECKED : '');

/**
 * The Relatives tab of a student (`04`, Close relatives; `edge/close-relatives`;
 * task 2.5a): the linked relatives with relationship, main contact and phone;
 * the link switches and workplace and email as far as the reader may see them.
 * The Super Admin and the Academic Vice Principal add, change and unlink, the
 * phone typed first; the last relative stays, and unlinking the main contact
 * names the next one. Each row reads first; its form opens behind its button
 * through the side panel, one at a time (task 2.7c-2b-2b).
 */
export function StudentRelativesTab({
  studentId,
  name,
  panel,
}: {
  studentId: string;
  name: string;
  panel: PanelEditing;
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const relatives = useQuery(studentRelativesQuery(branchId, studentId));
  if (relatives.isError) {
    return (
      <ErrorState
        error={relatives.error}
        onRetry={() => {
          void relatives.refetch();
        }}
      />
    );
  }
  if (relatives.data === undefined) {
    return <LoadingOutline />;
  }
  const { canEdit } = relatives.data;
  const list = relatives.data.relatives;
  const addButton = canEdit && panel.editing !== 'relative-new' && (
    <Button
      variant="secondary"
      {...panel.opener('relative-new')}
      onClick={() => {
        panel.start('relative-new');
      }}
    >
      {t('people.relatives.add')}
    </Button>
  );
  // "Change responsible" (task 11.32; `04`): for a student with relatives only (review correction 2).
  const responsibleButton = canEdit && list.length > 0 && panel.editing === null && (
    <Button
      variant="secondary"
      {...panel.opener('responsible')}
      onClick={() => {
        panel.start('responsible');
      }}
    >
      {t('people.relatives.changeResponsible')}
    </Button>
  );
  return (
    <section className="grid gap-4">
      {list.length === 0 ? (
        <EmptyState
          text={t('people.relatives.none')}
          action={addButton === false ? undefined : addButton}
        />
      ) : (
        <ul className="grid gap-4">
          {list.map((relative) => (
            <li key={relative.relativeId} className="grid gap-3 rounded-lg border p-4">
              <RelativeRow relative={relative} />
              {canEdit && (
                <LinkActions
                  studentId={studentId}
                  studentName={name}
                  relative={relative}
                  others={list.filter((one) => one.relativeId !== relative.relativeId)}
                  panel={panel}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (addButton !== false || responsibleButton !== false) && (
        <div className="flex flex-wrap items-center gap-3">
          {addButton}
          {responsibleButton}
        </div>
      )}
      {panel.editing === 'responsible' && (
        <ChangeResponsible
          studentId={studentId}
          studentName={name}
          relatives={list}
          onDone={() => {
            panel.stop({ saved: true, key: 'responsible' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      )}
      {panel.editing === 'relative-new' && (
        <AddRelative
          studentId={studentId}
          studentName={name}
          first={list.length === 0}
          linked={list.map((one) => one.relativeId)}
          onDone={() => {
            panel.stop({ saved: true, key: 'relative-new' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      )}
    </section>
  );
}

/** One relative as the reader may see them; the extra phones under the main one (task 2.5b-2). */
function RelativeRow({ relative }: { relative: StudentRelative }) {
  const { t } = useTranslation();
  const notSet = t('people.relatives.notSet');
  const rows: [string, string][] = [
    [
      t('people.relatives.relationship'),
      t(`people.relatives.relationships.${relative.relationship}`),
    ],
    [
      t('people.relatives.phone'),
      relative.phone === null ? t('people.relatives.noPhone') : phoneText(relative.phone),
    ],
  ];
  if (relative.extraPhones.length > 0) {
    rows.push([t('people.relatives.extraPhones'), relative.extraPhones.map(phoneText).join(', ')]);
  }
  if (relative.identity !== null) {
    rows.push(
      [t('people.relatives.workplace'), relative.identity.workplace ?? notSet],
      [t('people.relatives.email'), relative.identity.email ?? notSet],
    );
  }
  return (
    <div className="grid gap-2">
      <p className="font-semibold">
        {relative.fullName}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {/* Task 11.34: only the responsible relative holds the family account. */}
          {relative.mainContact
            ? t('people.relatives.mainContact')
            : t('people.relatives.recordOnly')}
        </span>
      </p>
      <dl className="grid gap-2 text-sm">
        {rows.map(([term, value]) => (
          <div key={term} className="grid gap-0.5">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Sends a change of the links and puts the answer in place of the tab. */
function useLinkChange<Input>(
  studentId: string,
  send: (input: Input) => Promise<unknown>,
  after?: () => void,
) {
  const queryClient = useQueryClient();
  const { branchId } = useView();
  return useMutation({
    mutationFn: send,
    onSuccess: async (answer) => {
      queryClient.setQueryData<StudentRelatives>(
        studentRelativesQuery(branchId, studentId).queryKey,
        studentRelativesSchema.parse(answer),
      );
      after?.();
      await invalidateRelatives(queryClient);
    },
  });
}

/**
 * The actions of one link in its row (decision 12 of task 2.5a: the main
 * contact moves in one change): "Change the link" opens its form, and
 * "Unlink", only while another relative is linked (`04`: the last relative
 * stays), acts behind its confirmation, or first asks for the new main
 * contact when this one is the main contact. Both give way while another
 * form of the panel is open.
 */
function LinkActions({
  studentId,
  studentName,
  relative,
  others,
  panel,
}: {
  studentId: string;
  studentName: string;
  relative: StudentRelative;
  others: StudentRelative[];
  panel: PanelEditing;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const linkKey = `link:${relative.relativeId}`;
  const unlinkKey = `unlink:${relative.relativeId}`;
  const where = {
    header: branchHeader(),
    path: { id: studentId, relativeId: relative.relativeId },
  };
  const save = useLinkChange(studentId, (input: RelativeLinkEdit) =>
    answerOf(
      api.PATCH('/api/people/students/{id}/relatives/{relativeId}', { params: where, body: input }),
    ),
  );
  // The row goes with the unlink: the focus goes to "Add relative".
  const unlink = useLinkChange(
    studentId,
    (newMainContactId: string | null) =>
      answerOf(
        api.POST('/api/people/students/{id}/relatives/{relativeId}/unlink', {
          params: where,
          body: { newMainContactId },
        }),
      ),
    () => {
      // With the choice open it closes; done at once, "Saved." is said all the same.
      panel.stop({ saved: true, key: unlinkKey, focus: 'relative-new' });
      panel.point('relative-new', { saved: true });
    },
  );
  const askUnlink = async (newMainContactId: string | null) => {
    const go = await confirm({
      title: t('people.relatives.unlinkTitle'),
      text: t('people.relatives.unlinkText'),
      names: [relative.fullName, studentName],
      action: t('people.relatives.unlink'),
      destructive: true,
    });
    if (go) {
      unlink.mutate(newMainContactId);
    }
  };
  const needsNext = relative.mainContact && others.length > 0;
  return panel.editing === `link:${relative.relativeId}` ? (
    <LinkForm
      studentId={studentId}
      relative={relative}
      onSave={async (input) => {
        await save.mutateAsync(input);
        panel.stop({ saved: true, key: linkKey });
      }}
      onCancel={() => {
        panel.stop();
      }}
    />
  ) : panel.editing === `unlink:${relative.relativeId}` ? (
    <UnlinkChoiceForm
      studentId={studentId}
      relative={relative}
      others={others}
      pending={unlink.isPending}
      failure={unlink.error}
      onUnlink={(newMainContactId) => {
        void askUnlink(newMainContactId);
      }}
      onCancel={() => {
        unlink.reset();
        panel.stop();
      }}
    />
  ) : panel.editing === null ? (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="secondary"
        {...panel.opener(linkKey)}
        onClick={() => {
          panel.start(linkKey);
        }}
      >
        {t('people.relatives.changeLink')}
      </Button>
      {/* The last relative may go too (`04`, Relatives are optional). */}
      {
        <Button
          variant="secondary"
          {...panel.opener(unlinkKey)}
          disabled={unlink.isPending}
          onClick={() => {
            if (needsNext) {
              unlink.reset();
              panel.start(unlinkKey);
              return;
            }
            void askUnlink(null);
          }}
        >
          {t('people.relatives.unlink')}
        </Button>
      }
      <FailureAlert error={unlink.error} />
    </div>
  ) : null;
}

/** The switches of one link. */
function LinkForm({
  studentId,
  relative,
  onSave,
  onCancel,
}: {
  studentId: string;
  relative: StudentRelative;
  onSave: (input: RelativeLinkEdit) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const form = useRecordForm<LinkField, RelativeLinkEdit>({
    schema: LINK_SCHEMA,
    initial: {
      relationship: relative.relationship,
      mainContact: checked(relative.mainContact),
      portalAccess: checked(relative.portalAccess ?? true),
      receivesNotices: checked(relative.receivesNotices ?? true),
    },
    read: (typed) => ({
      relationship: typed.relationship,
      mainContact: typed.mainContact === CHECKED,
      portalAccess: typed.portalAccess === CHECKED,
      receivesNotices: typed.receivesNotices === CHECKED,
    }),
    save: onSave,
  });
  const option = (value: string, text: string) => ({ value, label: text });
  return (
    <RecordForm
      form={form}
      label={t('people.relatives.linkLabel', { name: relative.fullName })}
      onCancel={onCancel}
    >
      <SelectField
        label={t('people.relatives.relationship')}
        options={RELATIONSHIPS.map((one) =>
          option(one, t(`people.relatives.relationships.${one}`)),
        )}
        {...form.bind('relationship')}
      />
      {/* The main contact is moved by marking another one (decision 12). */}
      {!relative.mainContact && (
        <CheckboxField label={t('people.relatives.mainContact')} {...form.bind('mainContact')} />
      )}
      {/* Task 11.34: the two switches count, and are shown, only on the responsible link. */}
      {(relative.mainContact || form.bind('mainContact').value === CHECKED) && (
        <CheckboxField label={t('people.relatives.portalAccess')} {...form.bind('portalAccess')} />
      )}
      {!relative.mainContact && form.bind('mainContact').value === CHECKED && (
        <SplitWarning studentId={studentId} relativeId={relative.relativeId} />
      )}
      {(relative.mainContact || form.bind('mainContact').value === CHECKED) && (
        <NoticesField
          label={t('people.relatives.receivesNotices')}
          {...form.bind('receivesNotices')}
        />
      )}
    </RecordForm>
  );
}

/**
 * The unlink of the main contact: another relative is chosen as the main
 * contact in the same action (`edge/close-relatives`, row 6).
 */
function UnlinkChoiceForm({
  studentId,
  relative,
  others,
  pending,
  failure,
  onUnlink,
  onCancel,
}: {
  studentId: string;
  relative: StudentRelative;
  others: StudentRelative[];
  pending: boolean;
  failure: unknown;
  onUnlink: (newMainContactId: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [nextMain, setNextMain] = useState('');
  // Unlink pressed with no new main contact chosen (issue #39, hand test of
  // 13 October 2026, finding 6): the select says what to do first.
  const [mainMissing, setMainMissing] = useState(false);
  const choice = others.some((one) => one.relativeId === nextMain) ? nextMain : '';
  return (
    <form
      data-slot="panel-form"
      className="grid gap-3"
      aria-label={t('people.relatives.unlinkLabel', { name: relative.fullName })}
      onSubmit={(event) => {
        event.preventDefault();
        if (choice === '') {
          setMainMissing(true);
          return;
        }
        onUnlink(choice);
      }}
    >
      <SelectField
        label={t('people.relatives.newMain')}
        options={[
          { value: '', label: t('people.relatives.choose') },
          ...others.map((one) => ({ value: one.relativeId, label: one.fullName })),
        ]}
        name="newMain"
        value={choice}
        required={requiredOf(NEW_MAIN_PAGE, { newMain: choice }, 'newMain')}
        error={mainMissing && choice === '' ? t('people.relatives.chooseMainFirst') : undefined}
        onChange={(event) => {
          setNextMain(event.target.value);
          setMainMissing(false);
        }}
      />
      {choice !== '' && <SplitWarning studentId={studentId} relativeId={choice} />}
      <FailureAlert error={failure} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="destructive" disabled={pending}>
          {t('people.relatives.unlink')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/**
 * A relative added to the student (task 11.32; `04`, Adding a relative): one
 * search first; a relative picked is linked, "Create a new relative" opens
 * the form with what was typed.
 */
function AddRelative({
  studentId,
  studentName,
  first,
  linked,
  onDone,
  onCancel,
}: {
  studentId: string;
  studentName: string;
  first: boolean;
  /** The relatives linked already, not offered by the search. */
  linked: readonly string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<
    { kind: 'find' } | { kind: 'found'; match: RelativeMatch } | { kind: 'new'; typed: Typed }
  >({ kind: 'find' });
  return (
    <section className="grid gap-3">
      <h3 className={SECTION_TITLE}>{t('people.relatives.add')}</h3>
      {step.kind === 'find' ? (
        <>
          <RelativeFinder
            exclude={linked}
            onPick={(match) => {
              setStep({ kind: 'found', match });
            }}
            onCreate={(typed) => {
              setStep({ kind: 'new', typed });
            }}
          />
          <div>
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t('form.cancel')}
            </Button>
          </div>
        </>
      ) : step.kind === 'found' ? (
        <LinkFoundForm
          key={step.match.id}
          studentId={studentId}
          studentName={studentName}
          match={step.match}
          first={first}
          onDone={onDone}
          onCancel={onCancel}
        />
      ) : (
        <NewRelativeForm
          studentId={studentId}
          studentName={studentName}
          first={first}
          typed={step.typed}
          linked={linked}
          onFound={(match) => {
            setStep({ kind: 'found', match });
          }}
          onDone={onDone}
          onCancel={onCancel}
        />
      )}
    </section>
  );
}

/**
 * The warning before a change of the main contact (`04`, Change responsible:
 * "A change of main contact that would leave brothers and sisters with
 * different responsible relatives shows a warning naming the others; it is
 * not refused"; review correction 3): read from the preview, a warning only.
 */
export function SplitWarning({
  studentId,
  relativeId,
  forSiblings = false,
}: {
  studentId: string;
  /** The relative that becomes the main contact; `null` for a new one. */
  relativeId: string | null;
  /** "For them too" is ticked: those it moves are no split. */
  forSiblings?: boolean;
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const preview = useQuery(responsiblePreviewQuery(branchId, studentId, relativeId));
  if (preview.isError) {
    return <FailureAlert error={preview.error} />;
  }
  if (preview.data === undefined) {
    return null;
  }
  const named = preview.data.split
    .filter((one) => !(forSiblings && one.moves))
    .map((one) => `${one.firstName} ${one.lastName}`);
  const counted = preview.data.splitElsewhere
    .filter((one) => !(forSiblings && one.moves))
    .map((one) => t('people.relatives.inBranch', { count: one.count, branch: one.branchName }));
  const all = [...named, ...counted];
  if (all.length === 0) {
    return null;
  }
  return (
    <p role="status" className="text-sm">
      {t('people.relatives.splitWarning', { names: all.join(', ') })}
    </p>
  );
}

/** A relative the search found, linked with the switches of the link. */
function LinkFoundForm({
  studentId,
  studentName,
  match,
  first,
  onDone,
  onCancel,
}: {
  studentId: string;
  studentName: string;
  match: RelativeMatch;
  first: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const add = useLinkChange(
    studentId,
    (input: RelativeLinkInput) =>
      answerOf(
        api.POST('/api/people/students/{id}/relatives', {
          params: { header: branchHeader(), path: { id: studentId } },
          body: input,
        }),
      ),
    onDone,
  );
  const form = useRecordForm<LinkField, RelativeLinkInput>({
    schema: FOUND_SCHEMA,
    initial: {
      relationship: '',
      mainContact: checked(first),
      portalAccess: CHECKED,
      receivesNotices: CHECKED,
    },
    read: (typed) => ({
      kind: 'existing',
      relativeId: match.id,
      phone: match.phone,
      relationship: typed.relationship,
      mainContact: typed.mainContact === CHECKED,
      portalAccess: typed.portalAccess === CHECKED,
      receivesNotices: typed.receivesNotices === CHECKED,
    }),
    save: async (input) => {
      await add.mutateAsync(input);
    },
  });
  const option = (value: string, text: string) => ({ value, label: text });
  const main = form.bind('mainContact').value === CHECKED;
  return (
    <RecordForm
      form={form}
      label={t('people.relatives.formLabel', { name: studentName })}
      onCancel={onCancel}
    >
      <p role="status" className="text-sm">
        {t('people.relatives.linking', {
          name: match.fullName,
          phone: match.phone === null ? t('people.relatives.noPhone') : phoneText(match.phone),
        })}
      </p>
      <SelectField
        label={t('people.relatives.relationship')}
        options={[
          option('', t('people.relatives.choose')),
          ...RELATIONSHIPS.map((one) => option(one, t(`people.relatives.relationships.${one}`))),
        ]}
        {...form.bind('relationship')}
      />
      {!first && (
        <CheckboxField label={t('people.relatives.mainContact')} {...form.bind('mainContact')} />
      )}
      {!first && main && <SplitWarning studentId={studentId} relativeId={match.id} />}
      {/* Task 11.34: the two switches count, and are shown, only on the responsible link. */}
      {(first || main) && (
        <CheckboxField label={t('people.relatives.portalAccess')} {...form.bind('portalAccess')} />
      )}
      {(first || main) && (
        <NoticesField
          label={t('people.relatives.receivesNotices')}
          {...form.bind('receivesNotices')}
        />
      )}
    </RecordForm>
  );
}

/** A new relative, the search's text taken over (`04`, Adding a relative). */
function NewRelativeForm({
  studentId,
  studentName,
  first,
  typed: start,
  linked,
  onFound,
  onDone,
  onCancel,
}: {
  studentId: string;
  studentName: string;
  first: boolean;
  typed: Typed;
  linked: readonly string[];
  onFound: (match: RelativeMatch) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [match, setMatch] = useState<{ phone: string; holder: RelativeHolder } | null>(null);
  const [staffMatch, setStaffMatch] = useState<StaffMatch | null>(null);
  const add = useLinkChange(
    studentId,
    (input: RelativeLinkInput) =>
      answerOf(
        api.POST('/api/people/students/{id}/relatives', {
          params: { header: branchHeader(), path: { id: studentId } },
          body: input,
        }),
      ),
    onDone,
  );
  const storedPhone = (typed: string): string | null => {
    const parsed = relativePhoneSchema.safeParse(typed);
    return parsed.success ? parsed.data : null;
  };
  const lookup = usePhoneLookup(phoneMatch);
  const lookUp = (typedPhone: string) => {
    const typed = storedPhone(typedPhone);
    if (typed === null || typed === match?.phone) {
      return;
    }
    void lookup(typed).then((answer) => {
      const holder = answer.holder;
      setMatch(holder === null || holder.id === null ? null : { phone: typed, holder });
      setStaffMatch(staffMatchOf(typed, answer));
    });
  };
  const form = useRecordForm<AddField, RelativeLinkInput>({
    schema: ADD_SCHEMA,
    initial: {
      owner: SAME_PERSON,
      previousPhone: `${DEFAULT_PHONE_PREFIX} `,
      previousUnknown: '',
      phone: start.phone === '' ? `${DEFAULT_PHONE_PREFIX} ` : start.phone,
      fullName: start.fullName,
      workplace: '',
      email: '',
      relationship: '',
      mainContact: checked(first),
      portalAccess: CHECKED,
      receivesNotices: CHECKED,
      ...extraPhonesInitial(EXTRA_FIELDS, []),
    },
    read: (typed) => {
      const noPhone = phoneLeftEmpty(typed.phone);
      const phoneNow = noPhone ? null : storedPhone(typed.phone);
      const link = {
        relationship: typed.relationship,
        mainContact: typed.mainContact === CHECKED,
        portalAccess: typed.portalAccess === CHECKED,
        receivesNotices: typed.receivesNotices === CHECKED,
      };
      const matched =
        match !== null && phoneNow === match.phone && match.holder.id !== null ? match : null;
      if (matched !== null && matched.holder.id !== null && typed.owner === NEW_OWNER) {
        // "Different person, the number has a new owner" (task 2.5b-1).
        return {
          kind: 'new_owner',
          relative: {
            fullName: typed.fullName,
            phone: typed.phone,
            workplace: typed.workplace,
            email: typed.email,
            extraPhones: extraPhonesTyped(EXTRA_FIELDS, typed),
          },
          previousId: matched.holder.id,
          previousPhone: typed.previousUnknown === CHECKED ? null : typed.previousPhone,
          ...link,
        };
      }
      return matched !== null && matched.holder.id !== null
        ? { kind: 'existing', relativeId: matched.holder.id, phone: matched.phone, ...link }
        : {
            kind: 'new',
            relative: {
              ...newRelativeDetails(
                staffMatch,
                phoneNow,
                match !== null && match.phone === phoneNow,
                { fullName: typed.fullName, email: typed.email },
              ),
              phone: noPhone ? null : typed.phone,
              workplace: typed.workplace,
              extraPhones: extraPhonesTyped(EXTRA_FIELDS, typed),
            },
            ...link,
          };
    },
    save: async (typedInput) => {
      // H26: Save waits for the lookup of the phone it sends and links the person found.
      const found =
        typedInput.kind === 'new' && typedInput.relative.phone !== null
          ? (await lookup(typedInput.relative.phone)).holder
          : null;
      if (
        found !== null &&
        found.id !== null &&
        typedInput.kind === 'new' &&
        typedInput.relative.phone !== null
      ) {
        setMatch({ phone: typedInput.relative.phone, holder: found });
      }
      const input = linkingFound(typedInput, found);
      try {
        await add.mutateAsync(input);
      } catch (error) {
        const holder = phoneHolderOf(error);
        if (
          holder !== null &&
          holder.id !== null &&
          input.kind === 'new' &&
          input.relative.phone !== null
        ) {
          setMatch({
            phone: input.relative.phone,
            holder: { id: holder.id, fullName: holder.fullName, students: holder.students },
          });
        }
        throw error;
      }
    },
  });
  const phone = form.bind('phone');
  const noPhone = phoneLeftEmpty(phone.value);
  const found =
    !noPhone && match !== null && storedPhone(phone.value) === match.phone ? match.holder : null;
  // A staff member's phone (task 3.6b-1): the note, and the staff record's
  // name and email for a new relative when it is of the branch.
  const staff =
    !noPhone && staffMatch !== null && storedPhone(phone.value) === staffMatch.phone
      ? staffMatch
      : null;
  const staffHere = found === null ? (staff?.staff ?? null) : null;
  const option = (value: string, text: string) => ({ value, label: text });
  return (
    <RecordForm
      form={form}
      label={t('people.relatives.formLabel', { name: studentName })}
      onCancel={onCancel}
    >
      <PhoneField
        label={t('people.relatives.phone')}
        {...phone}
        note={smsWarning(phone.value) ? t('people.relatives.noSms') : undefined}
        // The lookup starts once a whole number is typed (H26), and again on leaving.
        onChange={(event) => {
          phone.onChange(event);
          lookUp(event.target.value);
        }}
        onBlur={() => {
          lookUp(phone.value);
        }}
      />
      {staff !== null && found === null && <StaffPhoneNote match={staff} />}
      {found !== null && (
        <OwnerChoice
          found={found}
          owner={form.bind('owner')}
          previousPhone={form.bind('previousPhone')}
          previousUnknown={form.bind('previousUnknown')}
          staffPhone={staff !== null}
        />
      )}
      {(found === null || (staff === null && form.bind('owner').value === NEW_OWNER)) && (
        <>
          <Field
            label={t('people.relatives.fullNameField')}
            autoComplete="off"
            {...(staffHere === null
              ? form.bind('fullName')
              : fromStaff(form.bind('fullName'), staffHere.fullName))}
          />
          {staffHere === null && (
            <SameNameQuestion
              fullName={form.bind('fullName').value}
              exclude={linked}
              onLink={onFound}
            />
          )}
          <ExtraPhonesField
            count={form.bind(EXTRA_FIELDS.count)}
            phones={EXTRA_FIELDS.phones.map((field) => form.bind(field))}
          />
          <Field
            label={t('people.relatives.workplace')}
            autoComplete="off"
            {...form.bind('workplace')}
          />
          <Field
            label={t('people.relatives.email')}
            type="email"
            autoComplete="off"
            {...(staffHere === null
              ? form.bind('email')
              : fromStaff(form.bind('email'), staffHere.email ?? ''))}
          />
        </>
      )}
      <SelectField
        label={t('people.relatives.relationship')}
        options={[
          option('', t('people.relatives.choose')),
          ...RELATIONSHIPS.map((one) => option(one, t(`people.relatives.relationships.${one}`))),
        ]}
        {...form.bind('relationship')}
      />
      {!first && (
        <CheckboxField label={t('people.relatives.mainContact')} {...form.bind('mainContact')} />
      )}
      {!first && form.bind('mainContact').value === CHECKED && (
        <SplitWarning studentId={studentId} relativeId={found?.id ?? null} />
      )}
      {/* Task 11.34: the two switches count, and are shown, only on the responsible link. */}
      {(first || form.bind('mainContact').value === CHECKED) && (
        <CheckboxField label={t('people.relatives.portalAccess')} {...form.bind('portalAccess')} />
      )}
      {(first || form.bind('mainContact').value === CHECKED) && (
        <NoticesField
          label={t('people.relatives.receivesNotices')}
          {...form.bind('receivesNotices')}
        />
      )}
    </RecordForm>
  );
}
