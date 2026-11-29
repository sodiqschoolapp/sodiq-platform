import { permits, PERMISSIONS, type AuditPersonKind } from '@sodiq/shared';
import { useTranslation } from 'react-i18next';
import { useView } from '@/features/access/use-view';
import { HistoryIcon } from '@/components/icons';
import { PageLink } from '@/components/page-links';

/**
 * "History" on the panel of a staff member, a student or a parent (task 2.6a):
 * the Audit log with every entry about the person, as the actor or as the
 * person or record of the entry (decision 5). Only for a role that reads the
 * log; the server decides what it shows.
 */
export function HistoryLink({ kind, id }: { kind: AuditPersonKind; id: string }) {
  const { t } = useTranslation();
  const { role } = useView();
  if (role === null || !permits(PERMISSIONS, role, 'audit_log', 'view')) {
    return null;
  }
  return (
    <PageLink to="/audit" search={{ person: `${kind}:${id}` }} icon={HistoryIcon}>
      {t('audit.history')}
    </PageLink>
  );
}
