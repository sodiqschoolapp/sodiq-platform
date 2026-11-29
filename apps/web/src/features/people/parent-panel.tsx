import {
  listName,
  phoneText,
  DEFAULT_PHONE_PREFIX,
  relativeDetailSchema,
  relativeMergeSchema,
  relativeIdentitySchema,
  relativePreviousPhoneSchema,
  type RelativeDetail,
  type RelativeEdit,
  type RelativeIdentity,
  type RelativeRecord,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf, ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { CHECKED, CheckboxField, PhoneField, SelectField } from '@/components/field';
import { ErrorState, LoadingOutline } from '@/components/states';
import { useRecordForm, type RecordFormState } from '@/components/form/use-record-form';
import { PanelActions } from '@/components/list/panel-actions';
import { usePanelEditing } from '@/components/list/use-panel-editing';
import { Button } from '@/components/ui/button';
import { HistoryLink } from '@/features/audit/history-link';
import { ParentAccountPart } from './parent-account-part';
import { ReportLink } from './report-link';
import { useView } from '@/features/access/use-view';
import { invalidateRelatives, phoneMatch, relativeDetailQuery } from './people-api';
import { asFormSchema } from './form-schema';
import { requiredOf } from '@/components/form/use-record-form';
import { RelativeForm, type TakenPhone } from './relative-form';
import { momentDateText } from '@/lib/dates';
import { SECTION_TITLE, SUBSECTION_TITLE } from '@/components/ui/control';

/** A student as the list of students names them: surname first (finding 27). */
const studentName = (student: { firstName: string; lastName: string }) => listName(student);

/**
 * A relative in the side panel of the Parents list (`04`, Close relatives:
 * "Shows the relative's data and all linked students. Editing the phone or
 * name here changes it for every linked student"; task 2.5a). The students of
 * other branches are a count (`edge`); workplace and email are read as
 * Identity, the Principal's behind a logged show (decision 5). The panel
 * reads first (task 2.7c-2b-2b): Edit at the bottom opens the record's form,
 * the same-person mark opens its picker in its section, one form at a time.
 */
export function ParentPanel({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const detail = useQuery(relativeDetailQuery(branchId, id));
  const [taken, setTaken] = useState<TakenPhone | null>(null);
  const navigate = useNavigate();
  const panel = usePanelEditing();
  const edit = useMutation({
    mutationFn: (record: RelativeEdit) =>
      answerOf(
        api.PATCH('/api/people/relatives/{id}', {
          params: { header: branchHeader(), path: { id } },
          body: record,
        }),
      ),
    onSuccess: async (answer) => {
      queryClient.setQueryData(
        relativeDetailQuery(branchId, id).queryKey,
        relativeDetailSchema.parse(answer),
      );
      await invalidateRelatives(queryClient);
    },
  });

  /**
   * After a merge the record that stays is shown, also when it is the other
   * one (spec review of the build, finding 9): the form of this record goes
   * first, so its refused phone is no unsent change, then the panel moves to
   * the record that stays. The list is read again.
   */
  const [keptId, setKeptId] = useState<string | null>(null);
  const merged = async (answer: unknown) => {
    const kept = relativeDetailSchema.parse(answer);
    queryClient.setQueryData(relativeDetailQuery(branchId, kept.id).queryKey, kept);
    setTaken(null);
    if (kept.id !== id) {
      setKeptId(kept.id);
    } else {
      // This record stays: the merge saved the phone typed into its form.
      panel.stop({ saved: true, key: 'record' });
    }
    await invalidateRelatives(queryClient);
  };
  useEffect(() => {
    if (keptId !== null) {
      void navigate({
        to: '/people/parents',
        search: (previous) => ({ ...previous, open: keptId }),
        replace: true,
      });
    }
  }, [keptId, navigate]);

  if (keptId !== null) {
    return <LoadingOutline />;
  }

  if (detail.isError) {
    return (
      <ErrorState
        error={detail.error}
        onRetry={() => {
          void detail.refetch();
        }}
      />
    );
  }
  if (detail.data === undefined) {
    return <LoadingOutline />;
  }
  const relative = detail.data;
  return (
    <div className="grid gap-6">
      {panel.editing === 'record' ? (
        // The record's form takes the read view's place; the choices for a
        // taken phone follow it, so its Save and Cancel stay with it.
        <section className="grid gap-3">
          <h3 className={SECTION_TITLE}>{t('people.relatives.recordTitle')}</h3>
          <RelativeForm
            key={`${relative.id}-record`}
            relative={relative}
            label={t('people.relatives.formLabel', { name })}
            onSave={async (record: RelativeRecord) => {
              await edit.mutateAsync(record);
              setTaken(null);
              panel.stop({ saved: true, key: 'record' });
            }}
            onTaken={setTaken}
            onCancel={() => {
              setTaken(null);
              panel.stop();
            }}
          />
          {taken !== null && (
            <TakenChoices
              key={taken.record.phone}
              relative={relative}
              taken={taken}
              onEdit={async (body) => {
                await edit.mutateAsync(body);
                setTaken(null);
                panel.stop({ saved: true, key: 'record' });
              }}
              onMerged={merged}
              onCancel={() => {
                setTaken(null);
              }}
            />
          )}
        </section>
      ) : (
        <>
          <RelativeTerms relative={relative} />
          {/* The pages about the person, side by side; nothing is left when the role has neither. */}
          <div className="flex flex-wrap gap-2 empty:hidden">
            <HistoryLink kind="relative" id={relative.id} />
            <ReportLink kind="relative" id={relative.id} />
          </div>
          <ParentAccountPart relativeId={relative.id} name={relative.fullName} />
          <section className="grid gap-2">
            <h3 className={SECTION_TITLE}>{t('people.relatives.students')}</h3>
            <ul className="grid gap-1 text-sm">
              {relative.students.map((student) => (
                <li key={student.id} className="flex flex-wrap gap-x-2">
                  <Link
                    to="/people/students"
                    search={{ open: student.id }}
                    className="font-semibold text-link underline-offset-4 hover:underline"
                  >
                    {studentName(student)}
                  </Link>
                  <span className="text-muted-foreground">
                    {t(`people.relatives.relationships.${student.relationship}`)}
                  </span>
                  {student.mainContact && (
                    <span className="text-muted-foreground">
                      {t('people.relatives.mainContact')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {relative.elsewhere > 0 && (
              <p className="text-sm text-muted-foreground">
                {t('people.relatives.elsewhereCount', { count: relative.elsewhere })}
              </p>
            )}
          </section>
          {(relative.samePerson !== null || relative.samePersonElsewhere) && (
            <SamePersonSection relative={relative} />
          )}
        </>
      )}
      {panel.editing === null && (
        <PanelActions
          primary={
            relative.canEdit && (
              <Button
                {...panel.opener('record')}
                onClick={() => {
                  panel.start('record', () => {
                    setTaken(null);
                  });
                }}
              >
                {t('form.edit')}
              </Button>
            )
          }
          saved={panel.saved}
        />
      )}
    </div>
  );
}

/** The new phone of the earlier holder, or "unknown" (no valid phone). */
const PREVIOUS_SCHEMA = asFormSchema<{ previousPhone: string | null }>(
  relativePreviousPhoneSchema,
  () => ['previousPhone'],
);

/**
 * A phone change refused because the number exists (`edge/close-relatives`,
 * rows 2 and 3; task 2.5b-1, decision 8): "Merge" when the holder may be
 * merged by this reader, and always "the number has a new owner", which asks
 * for the holder's new phone or "unknown" (no valid phone).
 */
function TakenChoices({
  relative,
  taken,
  onEdit,
  onMerged,
  onCancel,
}: {
  relative: RelativeDetail;
  taken: TakenPhone;
  onEdit: (body: RelativeEdit) => Promise<void>;
  onMerged: (answer: unknown) => Promise<void>;
  /** Closes the choices; the phone typed into the edit stays as it is. */
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [choice, setChoice] = useState<'merge' | 'owner' | null>(null);
  const [nameOf, setNameOf] = useState<'this' | 'other'>('this');
  const [phoneOf, setPhoneOf] = useState<'this' | 'other'>(
    relative.phone === null ? 'other' : 'this',
  );
  const holderName = taken.holder.fullName;
  const typed = taken.record.phone;
  const { branchId } = useView();
  // A phone that is also a staff member's is never handed to another person:
  // "new owner" is not offered (the owner's answer of 16 October 2026; task
  // 3.6b-1, decision 5). The server refuses it with `phone_is_staff` too.
  const staffCheck = useQuery({
    queryKey: ['people', 'relatives', 'phone-match', branchId, typed],
    queryFn: () => phoneMatch(typed),
  });
  const staffPhone =
    staffCheck.data !== undefined &&
    (staffCheck.data.staff !== null || staffCheck.data.staffElsewhere);
  /**
   * The holder's id, read by the phone match (the same holders as the merge
   * and the new owner); a phone that has no holder any more is the race of
   * `relative_phone_changed`.
   */
  const holderId = async (): Promise<string> => {
    const found = (await phoneMatch(typed)).holder;
    if (found?.id === undefined || found.id === null) {
      throw new ApiFailure('relative_phone_changed');
    }
    return found.id;
  };
  const merge = useMutation({
    mutationFn: async () => {
      const otherId = await holderId();
      return answerOf(
        api.POST('/api/people/relatives/{id}/merge', {
          params: { header: branchHeader(), path: { id: relative.id } },
          body: { otherId, thisPhone: relative.phone, otherPhone: typed, phoneOf, nameOf },
        }),
      );
    },
    onSuccess: onMerged,
  });
  // The new owner's form: its state stays here while the person looks at the merge.
  const owner = useRecordForm<
    'previousUnknown' | 'previousPhone',
    { previousPhone: string | null }
  >({
    schema: PREVIOUS_SCHEMA,
    initial: { previousUnknown: '', previousPhone: `${DEFAULT_PHONE_PREFIX} ` },
    read: (values) => ({
      previousPhone: values.previousUnknown === CHECKED ? null : values.previousPhone,
    }),
    save: async ({ previousPhone }) => {
      await onEdit({ ...taken.record, newOwner: { previousId: await holderId(), previousPhone } });
    },
  });
  const bindOf = (name: string, value: string, set: (value: string) => void) => ({
    name,
    value,
    error: undefined,
    onChange: (event: { target: { value: string } }) => {
      set(event.target.value);
    },
  });
  const choose = (next: 'merge' | 'owner', text: string) => (
    <Button
      variant="secondary"
      aria-pressed={choice === next}
      onClick={() => {
        setChoice(next);
      }}
    >
      {text}
    </Button>
  );
  /**
   * Leaves the choice, not the edit (issue #39, hand test of 13 October 2026,
   * finding 28; task 2.7b-2, decision 9). A previous phone typed into the new
   * owner's form is asked about first (`.claude/rules/web.md`).
   */
  const cancel = () => {
    if (choice !== 'owner' || !owner.dirty) {
      onCancel();
      return;
    }
    void confirm({
      title: t('unsent.leaveTitle'),
      text: t('unsent.leaveText'),
      names: [t('people.relatives.newOwner')],
      action: t('unsent.leave'),
      cancel: t('unsent.stay'),
      destructive: true,
    }).then((leaves) => {
      if (leaves) {
        onCancel();
      }
    });
  };
  return (
    <section className="grid gap-3" aria-label={t('people.relatives.takenTitle')}>
      <div className="flex flex-wrap gap-3">
        {taken.holder.mergeable &&
          choose('merge', t('people.relatives.mergeWith', { name: holderName }))}
        {staffCheck.data !== undefined &&
          !staffPhone &&
          choose('owner', t('people.relatives.newOwner'))}
        {/* Off while a merge or a new owner is on its way: it would land after the
            close. Not "Cancel": the record's form has its own (finding 26). */}
        <Button
          variant="secondary"
          disabled={merge.isPending || owner.status === 'saving'}
          onClick={cancel}
        >
          {t('people.relatives.closeChoices')}
        </Button>
      </div>
      {staffCheck.isError && (
        <ErrorState
          error={staffCheck.error}
          onRetry={() => {
            void staffCheck.refetch();
          }}
        />
      )}
      {staffPhone && (
        <p className="text-sm text-muted-foreground">{t('people.relatives.newOwnerStaff')}</p>
      )}
      {choice === 'merge' && (
        <div className="grid gap-3">
          {/* Both records side by side, with the students whose links move. */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1 text-sm">
              <h4 className={SUBSECTION_TITLE}>{t('people.relatives.thisRecord')}</h4>
              <p>{relative.fullName}</p>
              <p>
                {relative.phone === null
                  ? t('people.relatives.noPhone')
                  : phoneText(relative.phone)}
              </p>
              <ul className="text-muted-foreground">
                {relative.students.map((student) => (
                  <li key={student.id}>{studentName(student)}</li>
                ))}
              </ul>
              {relative.elsewhere > 0 && (
                <p className="text-muted-foreground">
                  {t('people.relatives.elsewhereCount', { count: relative.elsewhere })}
                </p>
              )}
            </div>
            <div className="grid gap-1 text-sm">
              <h4 className={SUBSECTION_TITLE}>{t('people.relatives.otherRecord')}</h4>
              <p>{holderName}</p>
              <p>{phoneText(typed)}</p>
              <p className="text-muted-foreground">
                {t('people.relatives.linkedCount', { count: taken.holder.students })}
              </p>
            </div>
          </div>
          <SelectField
            label={t('people.relatives.mergeName')}
            options={[
              { value: 'this', label: relative.fullName },
              { value: 'other', label: holderName },
            ]}
            {...bindOf('mergeName', nameOf, (value) => {
              setNameOf(value === 'other' ? 'other' : 'this');
            })}
            required={requiredOf(relativeMergeSchema, { nameOf, phoneOf }, 'nameOf')}
          />
          <SelectField
            label={t('people.relatives.mergePhone')}
            options={[
              ...(relative.phone === null
                ? []
                : [{ value: 'this', label: phoneText(relative.phone) }]),
              { value: 'other', label: phoneText(typed) },
            ]}
            {...bindOf('mergePhone', phoneOf, (value) => {
              setPhoneOf(value === 'other' ? 'other' : 'this');
            })}
            required={requiredOf(relativeMergeSchema, { nameOf, phoneOf }, 'phoneOf')}
          />
          <div className="flex flex-wrap items-center gap-3">
            {/* Danger: a merge is not undone; the record form's Save is the one primary. */}
            <Button
              variant="destructive"
              disabled={merge.isPending}
              onClick={() => {
                void confirm({
                  title: t('people.relatives.mergeTitle'),
                  text: t('people.relatives.mergeText'),
                  names: [
                    relative.fullName,
                    holderName,
                    ...relative.students.map((student) => studentName(student)),
                  ],
                  action: t('people.relatives.merge'),
                  destructive: true,
                }).then((go) => {
                  if (go) {
                    merge.mutate();
                  }
                });
              }}
            >
              {t('people.relatives.merge')}
            </Button>
            <FailureAlert error={merge.error} />
          </div>
        </div>
      )}
      {choice === 'owner' && !staffPhone && <NewOwnerForm owner={owner} holderName={holderName} />}
    </section>
  );
}

/**
 * "The number has a new owner": the earlier holder's new phone, or
 * "unknown". Its Save is secondary: the record's form above it holds the
 * panel's one primary (task 2.7c-2b-2b, decision 9).
 */
function NewOwnerForm({
  owner,
  holderName,
}: {
  owner: RecordFormState<'previousUnknown' | 'previousPhone'>;
  holderName: string;
}) {
  const { t } = useTranslation();
  return (
    <form
      className="grid gap-3"
      aria-label={t('people.relatives.newOwner')}
      onSubmit={(event) => {
        event.preventDefault();
        void owner.submit();
      }}
    >
      <CheckboxField
        label={t('people.relatives.previousUnknown', { name: holderName })}
        {...owner.bind('previousUnknown')}
      />
      {owner.bind('previousUnknown').value !== CHECKED && (
        <PhoneField
          label={t('people.relatives.previousPhone', { name: holderName })}
          {...owner.bind('previousPhone')}
        />
      )}
      <FailureAlert error={owner.failure} />
      <div>
        <Button type="submit" variant="secondary" disabled={owner.status === 'saving'}>
          {t('people.relatives.giveNumber')}
        </Button>
      </div>
    </form>
  );
}

/** Name, phone, and workplace and email as far as the reader may see them. */
function RelativeTerms({ relative }: { relative: RelativeDetail }) {
  const { t, i18n } = useTranslation();
  const [shown, setShown] = useState<RelativeIdentity | null>(null);
  const show = useMutation({
    mutationFn: async () =>
      relativeIdentitySchema.parse(
        await answerOf(
          api.POST('/api/people/relatives/{id}/show', {
            params: { header: branchHeader(), path: { id: relative.id } },
          }),
        ),
      ),
    onSuccess: setShown,
  });
  const notSet = t('people.relatives.notSet');
  const identity = relative.identity ?? shown;
  const rows: [string, string][] = [
    [t('people.relatives.fullName'), relative.fullName],
    [
      t('people.relatives.phone'),
      (relative.phone === null ? null : phoneText(relative.phone)) ??
        (relative.phoneInvalidSince === null
          ? t('people.relatives.noPhone')
          : t('people.relatives.noValidPhoneSince', {
              date: momentDateText(i18n.language, relative.phoneInvalidSince),
            })),
    ],
  ];
  // Contact, under the main phone (task 2.5b-2).
  if (relative.extraPhones.length > 0) {
    rows.push([t('people.relatives.extraPhones'), relative.extraPhones.map(phoneText).join(', ')]);
  }
  if (identity !== null) {
    rows.push(
      [t('people.relatives.workplace'), identity.workplace ?? notSet],
      [t('people.relatives.email'), identity.email ?? notSet],
    );
  } else if (relative.identityHidden) {
    rows.push(
      [t('people.relatives.workplace'), t('people.relatives.hidden')],
      [t('people.relatives.email'), t('people.relatives.hidden')],
    );
  }
  return (
    <section className="grid gap-3">
      <dl className="grid gap-2 text-sm">
        {rows.map(([term, value]) => (
          <div key={term} className="grid gap-0.5">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {relative.identityHidden && shown === null && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={show.isPending}
            onClick={() => {
              show.mutate();
            }}
          >
            {t('people.relatives.show')}
          </Button>
          <FailureAlert error={show.error} />
        </div>
      )}
    </section>
  );
}

/**
 * The mark "same person" (`edge/close-relatives`, row 8: a relative who is
 * also a staff member), read from the phones (task 3.6b-1, decision 3): the
 * staff member with a link to their panel, or "a staff member of another
 * branch" with no name (decision 2). Nobody sets or removes it: a corrected
 * phone changes it.
 */
function SamePersonSection({ relative }: { relative: RelativeDetail }) {
  const { t } = useTranslation();
  const same = relative.samePerson;
  return (
    <section className="grid gap-3" aria-label={t('people.relatives.sameTitle')}>
      <h3 className={SECTION_TITLE}>{t('people.relatives.sameTitle')}</h3>
      {same === null ? (
        <p className="text-sm text-muted-foreground">{t('people.relatives.sameElsewhere')}</p>
      ) : (
        <p className="flex flex-wrap gap-x-2 text-sm">
          <Link
            to="/people/staff"
            search={{ open: same.staffId }}
            className="font-semibold text-link underline-offset-4 hover:underline"
          >
            {same.name}
          </Link>
          <span className="text-muted-foreground">
            {t('people.relatives.staffIdOf', { staffId: same.staffNumber })}
          </span>
        </p>
      )}
    </section>
  );
}
