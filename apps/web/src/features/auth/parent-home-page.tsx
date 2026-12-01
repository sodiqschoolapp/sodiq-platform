import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { momentText } from '@/lib/dates';
import { LockIcon, LogoutIcon } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { DIGEST_FREQUENCIES, digestFrequencySchema } from '@sodiq/shared';
import { CHECKBOX, QUICK } from '@/components/ui/control';
import { cn } from '@/lib/utils';
import { LANGUAGE_NAMES } from '@/i18n/languages';
import { ErrorState, LoadingOutline } from '@/components/states';
import { chooseDigestFrequency, digestFrequencyQuery } from '@/features/portal/digest-api';
import { PortalShell, PortalTitle } from '@/features/portal/portal-shell';
import { AccountSection } from './account/account-section';
import { LanguageSection } from './account/language-section';
import { refreshSession, sessionQuery } from './session';
import { useLeaveSignedOut, useSignOut } from './use-sign-out';

/**
 * The parent's own account page (task 11.1, decision 13; inside the portal's frame since 19
 * November 2026): no staff menu and no branch, only what the owner approved for the parent
 * (`10`: "a parent changes only their own password, language and digest frequency"): the
 * language, the digest, the linked Telegram chats, the password change and sign-out.
 */
export function ParentHomePage(): React.JSX.Element {
  const { data: session } = useQuery(sessionQuery);
  const signOut = useSignOut();
  return (
    <ParentFrame signOut={signOut} name={session?.fullName ?? session?.login ?? ''}>
      <TelegramSection />
      <DigestSection />
    </ParentFrame>
  );
}

/** Task 11.35: the chats linked to the parent's own account, the earliest first. */
const telegramChatsQuery = {
  queryKey: ['auth', 'telegram-links'] as const,
  queryFn: () => answerOf(api.GET('/api/auth/telegram-links')),
};

/**
 * Task 11.4, several chats since task 11.35 (`10`, Telegram: "The portal lists the linked chats
 * (Telegram first name, the shared phone, the date linked), and the parent can unlink any of
 * them"): each chat with its language, this one marked, and "Unlink". Unlinking this chat ends
 * this session too, which then leaves signed out.
 */
function TelegramSection(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const leave = useLeaveSignedOut();
  const chats = useQuery(telegramChatsQuery);
  const unlink = useMutation({
    mutationFn: (linkId: string) =>
      answerOf(api.DELETE('/api/auth/telegram-links/{linkId}', { params: { path: { linkId } } })),
    onSettled: async (_answer, _error, linkId) => {
      const current = chats.data?.chats.find((chat) => chat.id === linkId)?.current === true;
      if (current) {
        const after = await refreshSession(queryClient).catch(() => null);
        if (after === null) {
          leave();
          return;
        }
      }
      await queryClient.invalidateQueries({ queryKey: telegramChatsQuery.queryKey });
    },
  });
  let body;
  if (chats.isError) {
    body = (
      <ErrorState
        error={chats.error}
        onRetry={() => {
          void chats.refetch();
        }}
      />
    );
  } else if (chats.data === undefined) {
    body = <LoadingOutline />;
  } else if (chats.data.chats.length === 0) {
    body = <p className="text-sm">{t('parent.telegramNone')}</p>;
  } else {
    body = (
      <ul className="grid gap-2">
        {chats.data.chats.map((chat) => {
          const name = chat.firstName ?? t('parent.chatUnnamed');
          return (
            <li
              key={chat.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
            >
              <div className="grid gap-0.5">
                <span className="text-sm font-semibold">
                  {name}
                  {chat.current ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {t('parent.thisChat')}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t('parent.chatLine', {
                    date: momentText(i18n.language, chat.linkedAt, {
                      month: 'long',
                      timeZone: 'Asia/Tashkent',
                    }),
                    language: LANGUAGE_NAMES[chat.language],
                  })}
                </span>
                {chat.phone === null ? null : (
                  <span className="text-xs text-muted-foreground">
                    {t('parent.chatPhone', { phone: chat.phone })}
                  </span>
                )}
              </div>
              <Button
                variant="secondary"
                disabled={unlink.isPending}
                onClick={() => {
                  void (async () => {
                    const yes = await confirm({
                      title: t('parent.unlinkTitle', { name }),
                      text: chat.current ? t('parent.unlinkThisText') : t('parent.unlinkText'),
                      action: t('parent.unlink'),
                      destructive: true,
                    });
                    if (yes) {
                      unlink.mutate(chat.id);
                    }
                  })();
                }}
              >
                {t('parent.unlink')}
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <AccountSection title={t('parent.telegram')}>
      {body}
      <FailureAlert error={unlink.error} />
    </AccountSection>
  );
}

/**
 * Task 11.5 (`10`: "In the portal a parent changes only their own password, language and digest
 * frequency"): how often the school's bot sends the digest, twice a week until chosen.
 */
function DigestSection(): React.JSX.Element {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const frequency = useQuery(digestFrequencyQuery);
  const choose = useMutation({
    mutationFn: chooseDigestFrequency,
    onSuccess: (answer) => {
      queryClient.setQueryData(digestFrequencyQuery.queryKey, answer);
    },
  });
  let body;
  if (frequency.isError) {
    body = (
      <ErrorState
        error={frequency.error}
        onRetry={() => {
          void frequency.refetch();
        }}
      />
    );
  } else if (frequency.data === undefined) {
    body = <LoadingOutline />;
  } else {
    body = (
      // One row per choice, so the whole of each one is read at phone width (the select cut
      // "Twice a week, Wednesday and Saturday at 19:00" short).
      <fieldset className="grid gap-1" disabled={choose.isPending}>
        <legend className="mb-1 text-sm font-semibold">{t('digest.parent.frequency')}</legend>
        {DIGEST_FREQUENCIES.map((value) => (
          <label
            key={value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-accent has-[:checked]:bg-muted',
              QUICK,
            )}
          >
            <input
              type="radio"
              name="digest-frequency"
              value={value}
              className={CHECKBOX}
              checked={frequency.data.frequency === value}
              onChange={(event) => {
                const chosen = digestFrequencySchema.safeParse(event.target.value);
                if (chosen.success) choose.mutate(chosen.data);
              }}
            />
            <span>{t(`digest.parent.frequencies.${value}`)}</span>
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <AccountSection title={t('digest.parent.title')}>
      {body}
      <FailureAlert error={choose.error} />
    </AccountSection>
  );
}

function ParentFrame({
  signOut,
  name,
  children,
}: {
  signOut: ReturnType<typeof useSignOut>;
  name: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <PortalShell studentId={undefined} ownPage>
      <PortalTitle {...(name === '' ? {} : { fact: name })}>{t('parent.title')}</PortalTitle>
      <LanguageSection />
      {children}
      <AccountSection title={t('parent.access')}>
        <div className="flex flex-wrap gap-2">
          <Link to="/parent/password" className={buttonVariants({ variant: 'secondary' })}>
            <LockIcon />
            {t('parent.password')}
          </Link>
          <Button
            variant="secondary"
            disabled={signOut.isPending}
            onClick={() => {
              signOut.mutate();
            }}
          >
            <LogoutIcon />
            {t('parent.signOut')}
          </Button>
        </div>
        <FailureAlert error={signOut.error} />
      </AccountSection>
    </PortalShell>
  );
}
