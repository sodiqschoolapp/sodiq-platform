import type { ParentLoginsRemade } from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiFailure } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { ErrorState, LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { parentLoginsKey, parentLoginsQuery, remakeParentLogins } from './parent-accounts-api';

/**
 * Task 11.31: "Logins to make again: N" on the Parents list, for the Super Admin
 * (`edge/people-roles-accounts`, the attempt limit; proposal 4.5). Shown only when the server
 * lists at least one account; the role check is the server's (`parent_logins`).
 */
export function ParentLoginsButton({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const logins = useQuery(parentLoginsQuery(enabled));
  const count = logins.data?.accounts.length ?? 0;
  if (!enabled || (count === 0 && !open)) return null;
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('people.parentLogins.button', { count })}
      </Button>
      {open && (
        <ParentLoginsDialog
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/**
 * The preview (old login → new login, own password set or not, chat linked or browser only) and
 * one Confirm. After it, the renamed list stays until the dialog is closed, with the accounts used
 * only in a browser marked for the school to tell (review correction 3 of #419). When the list
 * changed since it was shown, the server refuses and the preview is read again.
 */
export function ParentLoginsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const preview = useQuery(parentLoginsQuery(true));
  const key = useRef(crypto.randomUUID());
  const [changed, setChanged] = useState(false);
  const [done, setDone] = useState<ParentLoginsRemade | null>(null);
  const confirm = useMutation({
    mutationFn: async () => {
      if (preview.data === undefined) throw new Error('The preview is not read yet.');
      return remakeParentLogins(preview.data, key.current);
    },
    onSuccess: (answer) => {
      setDone(answer);
      void queryClient.invalidateQueries({ queryKey: parentLoginsKey });
    },
    onError: (error) => {
      if (error instanceof ApiFailure && error.code === 'parent_logins_changed') {
        // A new confirm is a new request: a new key.
        key.current = crypto.randomUUID();
        setChanged(true);
        void preview.refetch();
      }
    },
  });
  const title = t('people.parentLogins.title');
  const rows = done?.accounts ?? preview.data?.accounts ?? [];
  const browserOnly = rows.filter((row) => !row.chatLinked);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {preview.isError && done === null ? (
          <ErrorState
            error={preview.error}
            onRetry={() => {
              void preview.refetch();
            }}
          />
        ) : preview.data === undefined && done === null ? (
          <LoadingOutline />
        ) : (
          <div className="grid gap-4">
            <p>
              {done === null
                ? t('people.parentLogins.intro')
                : t('people.parentLogins.done', { count: rows.length })}
            </p>
            {changed && done === null && <p role="status">{t('people.parentLogins.changed')}</p>}
            <div className="max-h-[50vh] overflow-auto">
              <Table aria-label={title}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('people.parentLogins.name')}</TableHead>
                    <TableHead>{t('people.parentLogins.oldLogin')}</TableHead>
                    <TableHead>{t('people.parentLogins.newLogin')}</TableHead>
                    <TableHead>{t('people.parentLogins.ownPassword')}</TableHead>
                    <TableHead>{t('people.parentLogins.chat')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.accountId}>
                      <TableCell>{row.fullName}</TableCell>
                      <TableCell>{row.oldLogin}</TableCell>
                      <TableCell className="font-semibold">{row.newLogin}</TableCell>
                      <TableCell>
                        {row.ownPassword
                          ? t('people.parentLogins.yes')
                          : t('people.parentLogins.no')}
                      </TableCell>
                      <TableCell>
                        {row.chatLinked
                          ? t('people.parentLogins.chatLinked')
                          : t('people.parentLogins.browserOnly')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {browserOnly.length > 0 && (
              <p>{t('people.parentLogins.tellBrowserOnly', { count: browserOnly.length })}</p>
            )}
            {done === null && (preview.data?.cannotMake ?? 0) > 0 && (
              <p>{t('people.parentLogins.cannotMake', { count: preview.data?.cannotMake ?? 0 })}</p>
            )}
            {confirm.error !== null &&
              !(
                confirm.error instanceof ApiFailure &&
                confirm.error.code === 'parent_logins_changed'
              ) && <FailureAlert error={confirm.error} />}
          </div>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>
            {done === null ? t('people.parentLogins.back') : t('people.parentLogins.close')}
          </DialogClose>
          {done === null && (
            <Button
              disabled={confirm.isPending || preview.data === undefined || rows.length === 0}
              onClick={() => {
                confirm.mutate();
              }}
            >
              {t('people.parentLogins.confirm', { count: rows.length })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
