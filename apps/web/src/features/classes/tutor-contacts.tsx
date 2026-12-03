import {
  PERMISSIONS,
  classDisplayName,
  permits,
  phoneText,
  type TutorContact,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { failureText } from '@/api/failure-text';
import { Button } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { cn } from '@/lib/utils';
import { tutorContactsQuery } from './classes-api';

/** A refusal: the person teaches none of the classes, or the record is gone. Nothing is shown. */
const refusedBy = (error: unknown): boolean =>
  error instanceof ApiFailure &&
  (error.code === 'tutor_contacts_scope' ||
    error.code === 'permission_denied' ||
    error.code.endsWith('not_found'));

function ContactLine({ contact, named }: { contact: TutorContact; named: boolean }) {
  const { t } = useTranslation();
  const kind = contact.role === 'class_teacher' ? 'classTeacher' : 'tutor';
  const label = contact.acting
    ? t(`classes.tutorContacts.acting_${kind}`)
    : t(`classes.tutorContacts.${kind}`);
  const prefix = named ? `${classDisplayName(contact.grade, contact.name)} — ` : '';
  if (contact.person === null) {
    return (
      <p data-tutor-contact={contact.classId}>
        {prefix}
        {t(`classes.tutorContacts.none_${kind}`)}
      </p>
    );
  }
  const { firstName, lastName, phone } = contact.person;
  return (
    <p data-tutor-contact={contact.classId}>
      {prefix}
      {label}: {firstName} {lastName} ·{' '}
      {phone === null ? (
        <span>{t('classes.tutorContacts.noPhone')}</span>
      ) : (
        // A tap on a phone starts a call; a computer with a calling app takes it too (decision 5).
        <a href={`tel:${phone}`} className="text-link whitespace-nowrap" data-tutor-phone="true">
          {phoneText(phone)}
        </a>
      )}
    </p>
  );
}

/**
 * "Tutor: <name> · <phone>" for the classes of a journal (the Tutor of now) or of a lesson (the
 * Tutor at its start), one line per class; a group's lines start with the class (task 11.47).
 * Asked only where the role chosen has `tutor_contacts` (`web.md`: the role of the switcher and
 * the permission table); the server answers only the classes the person teaches.
 */
export function TutorContacts({
  of,
  className,
}: {
  of: { journalId: string } | { lessonId: string };
  className?: string;
}) {
  const { t } = useTranslation();
  const { role, branchId } = useView();
  const may = role !== null && permits(PERMISSIONS, role, 'tutor_contacts', 'view');
  const read = useQuery(tutorContactsQuery(branchId, of, may));
  if (!may || read.isPending) return null;
  if (read.isError) {
    if (refusedBy(read.error)) return null;
    return (
      <p className={cn('text-sm text-muted-foreground', className)} data-tutor-contacts="failed">
        {failureText(t, read.error)}{' '}
        <Button variant="ghost" size="sm" onClick={() => void read.refetch()}>
          {t('classes.tutorContacts.retry')}
        </Button>
      </p>
    );
  }
  const named = read.data.classes.length > 1;
  return (
    <div
      className={cn('grid gap-0.5 text-sm text-muted-foreground', className)}
      data-tutor-contacts="true"
    >
      {read.data.classes.map((contact) => (
        <ContactLine key={contact.classId} contact={contact} named={named} />
      ))}
    </div>
  );
}
