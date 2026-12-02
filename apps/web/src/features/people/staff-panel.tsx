import {
  academicYearName,
  classDisplayName,
  phoneText,
  gradeRanges,
  STAFF_STATUSES,
  staffBranchesSchema,
  staffDetailSchema,
  staffIdentitySchema,
  staffStatusAnswerSchema,
  staffStatusChangeSchema,
  staffTeachingSchema,
  type FirstPasswordSlip,
  type DivisionList,
  type InstructionLanguage,
  type StaffBranches,
  type StaffDetail,
  type StaffRecord,
  type StaffStatusChange,
  type StaffTeaching,
  type Subject,
  staffTeachingRequiredWhen,
} from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, branchHeader } from '@/api/client';
import { answerOf, ApiFailure } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { MoveLoads } from './move-loads';
import { SaveCancelled } from '@/components/form/save-cancelled';
import {
  CheckboxGroupField,
  DateField,
  listValue,
  listValues,
  SelectField,
} from '@/components/field';
import { RecordForm } from '@/components/form/record-form';
import { initialsOf, PersonPhoto } from '@/components/person-photo';
import { useRecordForm } from '@/components/form/use-record-form';
import { ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PanelActions } from '@/components/list/panel-actions';
import { usePanelEditing, type PanelEditing } from '@/components/list/use-panel-editing';
import { invalidateBranchesWithoutVice } from '@/features/access/vice-principal-banner';
import { HistoryLink } from '@/features/audit/history-link';
import { ReportLink } from './report-link';
import { useView } from '@/features/access/use-view';
import { classQuery } from '@/features/classes/classes-api';
import { nameOf } from '@/features/setup/setup-api';
import { AccountAccessSection } from './account-access-section';
import { AccountSection } from './account-section';
import { FirstPasswordSlipDialog } from './first-password-slip';
import {
  invalidateHeadTeachers,
  invalidateStaff,
  removeStaffPhoto,
  staffAccountKey,
  accountAccessKey,
  staffKey,
  setStaffPhoto,
  staffDetailQuery,
  staffPhotoQuery,
} from './people-api';
import { photoRefusalOf, shrinkPhoto } from './shrink-photo';
import { AvailabilitySection } from './availability-section';
import { asFormSchema, isGradesField, subjectsFieldOf } from './form-schema';
import { StaffForm } from './staff-form';
import { schoolDateText } from '@/lib/dates';
import { offeredSubjects } from './offered-subjects';
import { SECTION_TITLE } from '@/components/ui/control';

interface StaffPanelProps {
  id: string;
  name: string;
  divisions: DivisionList;
  subjects: readonly Subject[];
}

/**
 * A person in the side panel of the staff list: the record, the subjects and
 * languages, the branches and the status with its history (`04`; task 2.2a).
 * What the account may change comes from the server (`rights`), decided from
 * every current assignment, not from the role shown.
 */
export function StaffPanel({ id, name, divisions, subjects }: StaffPanelProps) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const detail = useQuery(staffDetailQuery(branchId, id));
  const panel = usePanelEditing();
  /** The answer of a change is the record as it now is; the lists are read again. */
  const refresh = async (answer: unknown) => {
    queryClient.setQueryData(
      staffDetailQuery(branchId, id).queryKey,
      staffDetailSchema.parse(answer),
    );
    await invalidateStaff(queryClient);
  };
  const where = () => ({ header: branchHeader(), path: { id } });

  const edit = useMutation({
    mutationFn: (record: StaffRecord) =>
      answerOf(api.PUT('/api/people/staff/{id}', { params: where(), body: record })),
    onSuccess: refresh,
  });
  const teaching = useMutation({
    mutationFn: (record: StaffTeaching) =>
      answerOf(api.PUT('/api/people/staff/{id}/teaching', { params: where(), body: record })),
    onSuccess: refresh,
  });
  const branches = useMutation({
    mutationFn: (record: StaffBranches) =>
      answerOf(api.PUT('/api/people/staff/{id}/branches', { params: where(), body: record })),
    onSuccess: refresh,
  });
  // The slip of a re-hire (task 2.3a, decision 7): shown once, kept nowhere
  // but here; the record is stored without it.
  const [slip, setSlip] = useState<FirstPasswordSlip | null>(null);
  const status = useMutation({
    // The answer of a re-hire holds a first password: the mutation keeps
    // nothing once the slip is handed to its dialog (correction 4).
    gcTime: 0,
    mutationFn: (change: StaffStatusChange) =>
      answerOf(api.POST('/api/people/staff/{id}/status', { params: where(), body: change })),
    onSuccess: async (answer) => {
      const parsed = staffStatusAnswerSchema.parse(answer);
      setSlip(parsed.slip);
      await refresh(answer);
      // A `left` ends the roles of the account, its appointments with them, and
      // an inactive or left Academic Vice Principal puts the branch in the alert.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: staffAccountKey(id) }),
        // What the sign-in access allows follows the roles and the status (task 2.3c-1).
        queryClient.invalidateQueries({ queryKey: accountAccessKey(id) }),
        // Task 11.40: the Staff list shows the account's state and Last slip.
        queryClient.invalidateQueries({ queryKey: staffKey() }),
        invalidateHeadTeachers(queryClient),
        invalidateBranchesWithoutVice(queryClient),
      ]);
    },
  });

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
  const staff = detail.data;

  // One form open at a time (task 2.7c-2b-2a): the record, the status, or
  // a form of a section (subjects, availability, branches, the account).
  return (
    <div className="grid gap-6">
      {panel.editing === 'record' ? (
        // The record's form takes the read view's place; its Save and Cancel are last.
        <section className="grid gap-3">
          <h3 className={SECTION_TITLE}>{t('people.staff.recordTitle')}</h3>
          <StaffForm
            key={`${staff.id}-record`}
            staff={staff}
            divisions={divisions}
            contactOnly={!staff.rights.all}
            label={name}
            onSave={async (record) => {
              await edit.mutateAsync(record);
              panel.stop({ saved: true, key: 'record' });
            }}
            onCancel={() => {
              panel.stop();
            }}
          />
          <MoveLoads error={edit.error} />
        </section>
      ) : panel.editing === 'status' ? (
        // The status and its history above the form that changes it.
        <div className="grid gap-3">
          <StatusSection staff={staff} />
          <StatusForm
            staff={staff}
            label={name}
            onSave={async (change) => {
              await status.mutateAsync(change);
              status.reset();
              panel.stop({ saved: true, key: 'status' });
            }}
            onCancel={() => {
              panel.stop();
            }}
          />
        </div>
      ) : (
        <>
          <PhotoSection
            staff={staff}
            name={name}
            onChange={refresh}
            quiet={panel.editing !== null}
          />
          <Overview staff={staff} divisions={divisions} />
          {/* The pages about the person, side by side; nothing is left when the role has neither. */}
          <div className="flex flex-wrap gap-2 empty:hidden">
            <HistoryLink kind="staff" id={staff.id} />
            <ReportLink kind="staff" id={staff.id} />
          </div>
          <TeachingSection
            staff={staff}
            divisions={divisions}
            subjects={subjects}
            label={name}
            panel={panel}
            onSave={async (record) => {
              await teaching.mutateAsync(record);
            }}
          />
          <AvailabilitySection id={staff.id} label={name} panel={panel} />
          {staff.rights.all && (
            <BranchesSection
              staff={staff}
              label={name}
              panel={panel}
              onSave={async (record) => {
                await branches.mutateAsync(record);
              }}
            />
          )}
          <StatusSection staff={staff} />
          {staff.rights.accounts && <AccountSection staff={staff} label={name} panel={panel} />}
          {staff.rights.accountAccess && (
            <AccountAccessSection staff={staff} label={name} quiet={panel.editing !== null} />
          )}
        </>
      )}
      {slip !== null && (
        <FirstPasswordSlipDialog
          slip={slip}
          issued={staff.today}
          onClose={() => {
            setSlip(null);
          }}
        />
      )}
      {panel.editing === null && (
        <PanelActions
          primary={
            staff.rights.contact && (
              <Button
                {...panel.opener('record')}
                onClick={() => {
                  panel.start('record');
                }}
              >
                {t('form.edit')}
              </Button>
            )
          }
          secondary={
            staff.rights.all && (
              <Button
                variant="secondary"
                {...panel.opener('status')}
                onClick={() => {
                  panel.start('status');
                }}
              >
                {t('people.staff.changeStatus')}
              </Button>
            )
          }
          saved={panel.saved}
        />
      )}
    </div>
  );
}

/**
 * The photo of the record (task 2.2c-2): shown to every reader, set and
 * removed by those who change the record's contact fields, the Super Admin
 * and the Academic Vice Principal (decision 2). The browser checks the type
 * and the 5 MB, then shrinks the photo before it is sent (answer 2).
 */
function PhotoSection({
  staff,
  name,
  onChange,
  quiet,
}: {
  staff: StaffDetail;
  name: string;
  onChange: (answer: unknown) => Promise<void>;
  /** A form of the panel is open: the photo's actions give way (task 2.7c-2b-2a). */
  quiet: boolean;
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const refusal = photoRefusalOf(file);
      if (refusal !== null) {
        throw new ApiFailure(refusal);
      }
      let shrunk: Blob;
      try {
        shrunk = await shrinkPhoto(file);
      } catch {
        throw new ApiFailure('photo_invalid');
      }
      return setStaffPhoto(staff.id, shrunk);
    },
    onSuccess: onChange,
  });
  const remove = useMutation({
    mutationFn: () => removeStaffPhoto(staff.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: staffDetailQuery(branchId, staff.id).queryKey,
      });
      await invalidateStaff(queryClient);
    },
  });
  const pending = upload.isPending || remove.isPending;

  return (
    <section className="grid gap-3" aria-label={t('people.staff.photo.title')}>
      <div className="flex flex-wrap items-center gap-4">
        <PersonPhoto
          name={name}
          initials={initialsOf(staff.firstName, staff.lastName)}
          photo={staff.photoId === null ? null : staffPhotoQuery(branchId, staff.id, staff.photoId)}
          size="lg"
        />
        {staff.rights.contact && !quiet && (
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png"
              className="hidden"
              aria-label={t(
                staff.photoId === null ? 'people.staff.photo.add' : 'people.staff.photo.change',
              )}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file !== undefined) {
                  remove.reset();
                  upload.mutate(file);
                }
              }}
            />
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                input.current?.click();
              }}
            >
              {t(staff.photoId === null ? 'people.staff.photo.add' : 'people.staff.photo.change')}
            </Button>
            {staff.photoId !== null && (
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  void confirm({
                    title: t('people.staff.photo.removeTitle'),
                    text: t('people.staff.photo.removeText'),
                    names: [name],
                    action: t('people.staff.photo.remove'),
                    destructive: true,
                  }).then((go) => {
                    if (go) {
                      upload.reset();
                      remove.mutate();
                    }
                  });
                }}
              >
                {t('people.staff.photo.remove')}
              </Button>
            )}
          </div>
        )}
      </div>
      <FailureAlert error={upload.error ?? remove.error} />
    </section>
  );
}

/** What everybody who sees the record reads; birth date and JSHSHIR behind a logged show for the Principal. */
function Overview({ staff, divisions }: { staff: StaffDetail; divisions: DivisionList }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { branchId } = useView();
  const [shown, setShown] = useState<{ birthDate: string | null; jshshir: string | null } | null>(
    null,
  );
  const show = useMutation({
    mutationFn: async () =>
      staffIdentitySchema.parse(
        await answerOf(
          api.POST('/api/people/staff/{id}/identity', {
            params: { header: branchHeader(), path: { id: staff.id } },
          }),
        ),
      ),
    onSuccess: setShown,
  });
  const divisionName = (id: string) => divisions.divisions.find((division) => division.id === id);
  const departmentName = (id: string | null) =>
    id === null
      ? null
      : divisions.divisions
          .flatMap((division) => division.departments)
          .find((department) => department.id === id);
  // Hidden from the Principal until shown; otherwise `null` is no date set (owner, 7 November 2026).
  const birthHidden = staff.identityHidden && shown === null;
  const birthDate = shown === null ? staff.birthDate : shown.birthDate;
  const jshshir = shown === null ? staff.jshshir : shown.jshshir;
  const number = new Intl.NumberFormat(language);
  const notSet = t('people.staff.notSet');
  // Every field of the record, named as its form names it (task 2.7c-2b-2a,
  // decision 4): the form now opens behind Edit.
  const rows: [string, string][] = [
    [t('people.staff.staffId'), staff.staffId],
    [t('people.staff.fatherName'), staff.fatherName ?? notSet],
    [
      t('people.staff.categories'),
      staff.categories.length === 0
        ? t('people.staff.none')
        : staff.categories.map((role) => t(`roles.${role}`)).join(', '),
    ],
    [t('people.staff.sex'), t(`people.staff.sexes.${staff.sex}`)],
    [
      t('people.staff.birthDate'),
      birthHidden
        ? t('people.staff.hidden')
        : birthDate === null
          ? notSet
          : schoolDateText(birthDate, language),
    ],
    [
      t('people.staff.educationLevel'),
      staff.educationLevel === null
        ? notSet
        : t(`people.staff.educationLevels.${staff.educationLevel}`),
    ],
    [
      t('people.staff.jshshir'),
      staff.identityHidden && shown === null ? t('people.staff.hidden') : (jshshir ?? notSet),
    ],
    [t('people.staff.phone'), staff.phone === null ? notSet : phoneText(staff.phone)],
    [t('people.staff.email'), staff.email ?? notSet],
    [
      t('people.staff.branches'),
      staff.branches
        .map((branch) =>
          branch.main ? t('people.staff.mainBranch', { name: branch.name }) : branch.name,
        )
        .join(', '),
    ],
    [
      t('people.staff.divisions'),
      staff.divisions
        .map((division) => {
          const found = divisionName(division.divisionId);
          const department = departmentName(division.departmentId);
          // Task 3.6b-3 (L195): the move shows from its start date.
          const planned =
            division.departmentMove === null
              ? undefined
              : departmentName(division.departmentMove.departmentId);
          const text = [
            found === undefined ? '' : nameOf(found.names, language),
            department === null || department === undefined
              ? null
              : division.departmentSince === null
                ? nameOf(department.names, language)
                : t('people.staff.departmentSince', {
                    name: nameOf(department.names, language),
                    date: schoolDateText(division.departmentSince, language),
                  }),
            division.departmentMove === null || planned === null || planned === undefined
              ? null
              : t('people.staff.departmentMove', {
                  name: nameOf(planned.names, language),
                  date: schoolDateText(division.departmentMove.startsOn, language),
                }),
          ]
            .filter((part) => part !== null)
            .join(', ');
          return division.main ? t('people.staff.mainDivisionText', { name: text }) : text;
        })
        .join('; '),
    ],
    [
      t('people.staff.admissionDate'),
      staff.admissionDate === null ? notSet : schoolDateText(staff.admissionDate, language),
    ],
    [
      t('people.staff.contractType'),
      staff.contractType === null ? notSet : t(`people.staff.contractTypes.${staff.contractType}`),
    ],
    [
      t('people.staff.contractDate'),
      staff.contractDate === null ? notSet : schoolDateText(staff.contractDate, language),
    ],
    [
      t('people.staff.weeklyLessons'),
      staff.weeklyLessons === null ? notSet : number.format(staff.weeklyLessons),
    ],
    [
      t('people.staff.dailyLessons'),
      staff.dailyLessons === null ? notSet : number.format(staff.dailyLessons),
    ],
  ];
  return (
    <section className="grid gap-3">
      <dl className="grid gap-2 text-sm">
        {rows.map(([term, value]) => (
          <div key={term} className="grid gap-0.5">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {/* The relative marked as the same person (task 2.5b-2), with a link to the Parent panel. */}
        {staff.sameAsRelative !== null && (
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">{t('people.staff.alsoParent')}</dt>
            <dd>
              <Link
                to="/people/parents"
                search={{ open: staff.sameAsRelative.id }}
                className="font-semibold text-link underline-offset-4 hover:underline"
              >
                {staff.sameAsRelative.fullName}
              </Link>
            </dd>
          </div>
        )}
      </dl>
      {staff.identityHidden && shown === null && branchId !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={show.isPending}
            onClick={() => {
              show.mutate();
            }}
          >
            {t('people.staff.showIdentity')}
          </Button>
          <FailureAlert error={show.error} />
        </div>
      )}
    </section>
  );
}

/**
 * Subjects with the grades taught and the languages of instruction (`04`).
 * The subjects offered are those of the person's Academic department; a
 * subject the person already has stays offered.
 */
function TeachingSection({
  staff,
  divisions,
  subjects,
  label,
  panel,
  onSave,
}: {
  staff: StaffDetail;
  divisions: DivisionList;
  subjects: readonly Subject[];
  label: string;
  panel: PanelEditing;
  onSave: (record: StaffTeaching) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const academic = divisions.divisions.find((division) => division.builtIn);
  // The department the server's rule reads: a planned move's, of the person
  // and of the subject (task 3.6b-3, decision 1 and correction 1).
  const academicDivision = staff.divisions.find((division) => division.divisionId === academic?.id);
  const department =
    academicDivision?.departmentMove?.departmentId ?? academicDivision?.departmentId;
  // Task 9.4e: a subject of grades 0–4 may come from any department.
  const offered = offeredSubjects(
    subjects,
    department,
    staff.subjects.map((own) => own.subjectId),
  );
  const plannedDepartment = academic?.departments.find(
    (one) => one.id === academicDivision?.departmentMove?.departmentId,
  );
  const subjectName = (id: string) => {
    const found = subjects.find((subject) => subject.id === id);
    return found === undefined ? '' : nameOf(found.names, language);
  };
  const gradeText = (grades: readonly number[]) => gradeRanges(grades);
  const languageText = (languages: readonly InstructionLanguage[]) =>
    languages.length === 0
      ? t('people.staff.none')
      : languages.map((one) => t(`people.staff.languages.${one}`)).join(', ');

  return (
    <section className="grid gap-3">
      <h3 className={SECTION_TITLE}>{t('people.staff.teachingTitle')}</h3>
      {plannedDepartment !== undefined && academicDivision?.departmentMove != null && (
        <p className="text-sm">
          {t('people.staff.teachingPlannedDepartment', {
            name: nameOf(plannedDepartment.names, language),
            date: schoolDateText(academicDivision.departmentMove.startsOn, language),
          })}
        </p>
      )}
      {panel.editing === 'teaching' && department !== undefined && department !== null ? (
        <TeachingForm
          key={`${staff.id}-teaching-${department}`}
          staff={staff}
          offered={offered}
          label={t('people.staff.teachingOf', { name: label })}
          onSave={async (record) => {
            await onSave(record);
            panel.stop({ saved: true, key: 'teaching' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      ) : (
        <>
          <dl className="grid gap-2 text-sm">
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t('people.staff.subjects')}</dt>
              <dd>
                {staff.subjects.length === 0
                  ? t('people.staff.none')
                  : staff.subjects
                      .map((own) => `${subjectName(own.subjectId)} (${gradeText(own.grades)})`)
                      .join('; ')}
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t('people.staff.languagesTitle')}</dt>
              <dd>{languageText(staff.languages)}</dd>
            </div>
            {/* "Classes taught, filled from the teaching load" (task 5.5c-2b), by year when two years have entries. */}
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t('people.staff.classesTaught')}</dt>
              {staff.classesTaught.length === 0 ? (
                <dd>{t('people.staff.none')}</dd>
              ) : (
                staff.classesTaught.map((year) => {
                  const list = year.entries
                    .map((entry) => {
                      const unit =
                        entry.grade === null
                          ? entry.name
                          : classDisplayName(entry.grade, entry.name);
                      const names = entry.subjectIds.map(subjectName).filter((name) => name !== '');
                      return names.length === 0 ? unit : `${unit} (${names.join(', ')})`;
                    })
                    .join('; ');
                  return (
                    <dd key={year.academicYearId}>
                      {staff.classesTaught.length === 1
                        ? list
                        : t('people.staff.classesTaughtOfYear', {
                            year: academicYearName(year.startDate, year.endDate),
                            list,
                          })}
                    </dd>
                  );
                })
              )}
            </div>
          </dl>
          {staff.rights.teaching && (
            <div className="flex flex-wrap items-center gap-3">
              {/* Switched off without an Academic department, with the line that says why. */}
              <Button
                variant="secondary"
                disabled={department === undefined || department === null}
                {...panel.opener('teaching')}
                onClick={() => {
                  panel.start('teaching');
                }}
              >
                {t('people.staff.changeTeaching')}
              </Button>
              {(department === undefined || department === null) && (
                <p className="text-sm text-muted-foreground">{t('people.staff.needsAcademic')}</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function TeachingForm({
  staff,
  offered,
  label,
  onSave,
  onCancel,
}: {
  staff: StaffDetail;
  offered: readonly Subject[];
  label: string;
  onSave: (record: StaffTeaching) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  type Fields = 'subjects' | 'languages' | `grades.${string}`;
  const initial: Record<string, string> = {
    subjects: listValue(staff.subjects.map((own) => own.subjectId)),
    languages: listValue(staff.languages),
  };
  for (const subject of offered) {
    initial[`grades.${subject.id}`] = listValue(
      (staff.subjects.find((own) => own.subjectId === subject.id)?.grades ?? []).map(String),
    );
  }
  const form = useRecordForm<Fields, StaffTeaching>({
    schema: asFormSchema<StaffTeaching>(staffTeachingSchema, subjectsFieldOf),
    requiredWhen: staffTeachingRequiredWhen,
    // Keyed by the person and the department: its own save keeps "Saved." (finding 18).
    followInitial: true,
    initial: initial,
    read: (typed) => ({
      subjects: listValues(typed.subjects).map((subjectId) => ({
        subjectId,
        grades: listValues(typed[`grades.${subjectId}`] ?? '')
          .map(Number)
          .sort((a, b) => a - b),
      })),
      languages: listValues(typed.languages),
    }),
    // Finding 21: a subject's grades say what is missing on Save, under that
    // subject's grades.
    // The languages too: a subject needs one (review of the build, must fix 1).
    checkedOnSave: [...(Object.keys(initial) as Fields[]).filter(isGradesField), 'languages'],
    message: (field) =>
      isGradesField(field)
        ? t('form.chooseGrade')
        : field === 'languages'
          ? t('form.chooseOne')
          : undefined,
    save: onSave,
  });
  const chosen = listValues(form.bind('subjects').value);
  return (
    <RecordForm form={form} label={label} onCancel={onCancel}>
      <CheckboxGroupField
        label={t('people.staff.subjects')}
        options={offered.map((subject) => ({
          value: subject.id,
          label: nameOf(subject.names, language),
        }))}
        {...form.bind('subjects')}
      />
      {offered
        .filter((subject) => chosen.includes(subject.id))
        .map((subject) => (
          <CheckboxGroupField
            key={subject.id}
            label={t('people.staff.gradesOf', { subject: nameOf(subject.names, language) })}
            options={subject.grades.map((grade) => ({
              value: String(grade),
              label: t('setup.subjects.grade', { grade }),
            }))}
            {...form.bind(`grades.${subject.id}`)}
          />
        ))}
      <CheckboxGroupField
        label={t('people.staff.languagesTitle')}
        options={(['uz', 'ru'] as const).map((one) => ({
          value: one,
          label: t(`people.staff.languages.${one}`),
        }))}
        {...form.bind('languages')}
      />
      <TutorLanguageHeld failure={form.failure} />
    </RecordForm>
  );
}

/**
 * Which class keeps a language on the record (task 3.1a, correction 5): the
 * class of the branch the refusal names, read by its id, or "a class of
 * another branch" when it names none. While the class is read, or when it
 * cannot be, the refusal's own text stands alone.
 */
function TutorLanguageHeld({ failure }: { failure: unknown }) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const held = failure instanceof ApiFailure && failure.code === 'tutor_language_held';
  const classId = held
    ? (failure.details?.find((one) => one.path === 'languages')?.recordId ?? null)
    : null;
  const named = useQuery({
    ...classQuery(branchId, classId ?? ''),
    enabled: branchId !== null && classId !== null,
  });
  if (!held) {
    return null;
  }
  if (classId === null) {
    return <p className="text-sm">{t('people.staff.tutorsClassElsewhere')}</p>;
  }
  if (named.data === undefined) {
    return null;
  }
  return (
    <p className="text-sm">
      {t('people.staff.tutorsClass', {
        name: classDisplayName(named.data.grade, named.data.name),
      })}
    </p>
  );
}

/**
 * The main and further branches (`04`): the Super Admin only (decision 18).
 * The overview reads them; the section holds the button of the form (task
 * 2.7c-2b-2a, decision 12).
 */
function BranchesSection({
  staff,
  label,
  panel,
  onSave,
}: {
  staff: StaffDetail;
  label: string;
  panel: PanelEditing;
  onSave: (record: StaffBranches) => Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <section className="grid gap-3">
      <h3 className={SECTION_TITLE}>{t('people.staff.branchesTitle')}</h3>
      {panel.editing === 'branches' ? (
        <BranchesForm
          staff={staff}
          label={label}
          onSave={async (record) => {
            await onSave(record);
            panel.stop({ saved: true, key: 'branches' });
          }}
          onCancel={() => {
            panel.stop();
          }}
        />
      ) : (
        <div>
          <Button
            variant="secondary"
            {...panel.opener('branches')}
            onClick={() => {
              panel.start('branches');
            }}
          >
            {t('people.staff.changeBranches')}
          </Button>
        </div>
      )}
    </section>
  );
}

function BranchesForm({
  staff,
  label,
  onSave,
  onCancel,
}: {
  staff: StaffDetail;
  label: string;
  onSave: (record: StaffBranches) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { branches } = useView();
  const main = staff.branches.find((branch) => branch.main)?.branchId ?? '';
  const form = useRecordForm<'mainBranchId' | 'furtherBranchIds', StaffBranches>({
    schema: asFormSchema<StaffBranches>(staffBranchesSchema, (path) => [...path]),
    initial: {
      mainBranchId: main,
      furtherBranchIds: listValue(
        staff.branches.filter((branch) => !branch.main).map((branch) => branch.branchId),
      ),
    },
    read: (typed) => ({
      mainBranchId: typed.mainBranchId,
      furtherBranchIds: listValues(typed.furtherBranchIds).filter(
        (id) => id !== typed.mainBranchId,
      ),
    }),
    save: onSave,
  });
  const chosenMain = form.bind('mainBranchId').value;
  return (
    <RecordForm
      form={form}
      label={t('people.staff.branchesOf', { name: label })}
      onCancel={onCancel}
    >
      <SelectField
        label={t('people.staff.mainBranchField')}
        options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
        {...form.bind('mainBranchId')}
      />
      <CheckboxGroupField
        label={t('people.staff.furtherBranches')}
        options={branches
          .filter((branch) => branch.id !== chosenMain)
          .map((branch) => ({ value: branch.id, label: branch.name }))}
        {...form.bind('furtherBranchIds')}
      />
    </RecordForm>
  );
}

/**
 * The status with its history (`edge/people-roles-accounts`, Staff over time:
 * "Each status change has a date, which can be in the future").
 */
function StatusSection({ staff }: { staff: StaffDetail }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <section className="grid gap-3">
      <h3 className={SECTION_TITLE}>{t('people.staff.statusTitle')}</h3>
      <p className="text-sm">
        {staff.status === null
          ? t('people.staff.notStarted')
          : t(`people.staff.statuses.${staff.status}`)}
        {staff.planned !== null && (
          <>
            {' '}
            {t('people.staff.planned', {
              status: t(`people.staff.statuses.${staff.planned.status}`),
              date: schoolDateText(staff.planned.from, language),
            })}
          </>
        )}
      </p>
      <table className="text-sm">
        <caption className="sr-only">{t('people.staff.historyTitle')}</caption>
        <thead>
          <tr className="text-left text-muted-foreground">
            <th scope="col" className="py-1 pr-3 font-normal">
              {t('people.staff.statusColumn')}
            </th>
            <th scope="col" className="py-1 pr-3 font-normal">
              {t('people.staff.from')}
            </th>
            <th scope="col" className="py-1 font-normal">
              {t('people.staff.until')}
            </th>
          </tr>
        </thead>
        <tbody>
          {staff.statuses.map((row) => (
            <tr key={row.id}>
              <td className="py-1 pr-3">{t(`people.staff.statuses.${row.status}`)}</td>
              <td className="py-1 pr-3">{schoolDateText(row.from, language)}</td>
              <td className="py-1">
                {row.until === null ? '' : schoolDateText(row.until, language)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * A change of the status, the Super Admin's, opened by "Change status" at the
 * bottom of the panel (task 2.7c-2b-2a); it replaces a change planned after
 * today.
 */
function StatusForm({
  staff,
  label,
  onSave,
  onCancel,
}: {
  staff: StaffDetail;
  label: string;
  onSave: (change: StaffStatusChange) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const confirm = useConfirm();
  const form = useRecordForm<'status' | 'from', StaffStatusChange>({
    schema: asFormSchema<StaffStatusChange>(staffStatusChangeSchema, (path) => [...path]),
    initial: { status: '', from: staff.today },
    // A status change cannot be taken back once its date has come, and "left"
    // ends every role of the person's account (`.claude/rules/web.md`).
    save: async (change) => {
      const go = await confirm({
        title: t('people.staff.statusConfirmTitle', {
          status: t(`people.staff.statuses.${change.status}`),
          date: schoolDateText(change.from, language),
        }),
        text:
          change.status === 'left'
            ? t('people.staff.statusConfirmLeft')
            : t('people.staff.statusConfirmText'),
        names: [label],
        action: t('people.staff.statusConfirmAction'),
        destructive: change.status !== 'active',
      });
      if (!go) {
        throw new SaveCancelled();
      }
      await onSave(change);
    },
  });
  return (
    <RecordForm form={form} label={t('people.staff.statusOf', { name: label })} onCancel={onCancel}>
      <SelectField
        label={t('people.staff.newStatus')}
        options={[
          { value: '', label: t('people.staff.choose') },
          ...STAFF_STATUSES.map((one) => ({
            value: one,
            label: t(`people.staff.statuses.${one}`),
          })),
        ]}
        {...form.bind('status')}
      />
      <DateField label={t('people.staff.from')} min={staff.today} {...form.bind('from')} />
    </RecordForm>
  );
}
