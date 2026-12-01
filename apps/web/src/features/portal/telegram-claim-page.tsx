import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  telegramClaimSchema,
  type TelegramClaim,
} from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { ApiFailure, answerOf } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { Field, PasswordField } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { LoadingOutline } from '@/components/states';
import { Button } from '@/components/ui/button';
import { AuthPage } from '@/features/auth/auth-page';
import { REPEAT_PAGE } from '@/features/auth/page-checks';
import { keepSession, STEP_PATH, stepOf, type Session } from '@/features/auth/session';
import { telegramLaunchData } from './telegram';

/**
 * Task 11.36: the mini app's "Choose your password" page that the bot's button opens
 * (`MINI_APP_CLAIM_PATH`; `10`, Signing up through the bot, step 7): the login filled in and read
 * only, the new password twice with the eye and the rule shown. Saving sets the password, links
 * the chat and opens the parent's pages. The key and the login come in the address; the server
 * sets the password of the key's account only (plan of #424, decision 6). Opened outside
 * Telegram, or without a key, it says to open it from the bot.
 *
 * It first signs in by Telegram's launch data, as `/portal/telegram` does: a chat already linked
 * (its password chosen here earlier, the bot's old "Open the app" button pressed again) opens the
 * portal, and only a chat that is not linked sees the form (the owner, 1 December 2026: the form
 * shown again after the password was chosen was confusing).
 */
export function TelegramClaimPage(): React.JSX.Element {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { key, login } = useSearch({ from: '/portal/telegram/claim' });
  const launch = telegramLaunchData();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  const started = useRef(false);

  const go = (answer: unknown) => {
    const session: Session = keepSession(queryClient, answer);
    const step = stepOf(session);
    if (step === 'none') void navigate({ to: '/portal' });
    else void navigate({ to: STEP_PATH[step] });
  };

  const opening = useMutation({
    mutationFn: (telegramInitData: string) =>
      answerOf(api.POST('/api/auth/sign-in', { body: { telegramInitData } })),
    onSuccess: go,
    onError: () => {
      setAsking(true);
    },
  });

  useEffect(() => {
    if (launch === undefined || key === undefined || started.current) {
      return;
    }
    started.current = true;
    opening.mutate(launch);
  }, [launch, key, opening]);

  const claim = useMutation({
    mutationFn: (body: TelegramClaim) => answerOf(api.POST('/api/telegram/claim', { body })),
    onSuccess: (answer) => {
      keepSession(queryClient, answer);
      void navigate({ to: '/portal' });
    },
  });

  if (launch === undefined || key === undefined) {
    return (
      <AuthPage title={t('portal.claim.title')}>
        <p className="text-sm">{t('portal.claim.openFromBot')}</p>
      </AuthPage>
    );
  }

  if (!asking) {
    return (
      <AuthPage title={t('portal.claim.title')}>
        <div className="grid gap-4">
          <p className="text-sm">{t('portal.telegram.opening')}</p>
          <LoadingOutline lines={2} />
        </div>
      </AuthPage>
    );
  }

  // "Not linked" is no failure: the form is the next step. Anything else is said.
  const openingFailure =
    opening.error instanceof ApiFailure && opening.error.code === 'telegram_sign_in_needed'
      ? null
      : opening.error;

  let passwordError: string | undefined;
  if (password !== '' || checked) {
    if (password.length < PASSWORD_MIN_LENGTH) {
      passwordError = t('password.tooShort', { min: PASSWORD_MIN_LENGTH });
    } else if (password.length > PASSWORD_MAX_LENGTH) {
      passwordError = t('password.tooLong', { max: PASSWORD_MAX_LENGTH });
    }
  }
  const repeatError =
    (repeat !== '' || checked) && repeat !== password ? t('password.mismatch') : undefined;
  const typed = { telegramInitData: launch, key, password };

  function submit(event: FormEvent) {
    event.preventDefault();
    setChecked(true);
    if (
      launch === undefined ||
      key === undefined ||
      password.length < PASSWORD_MIN_LENGTH ||
      password.length > PASSWORD_MAX_LENGTH ||
      repeat !== password
    ) {
      return;
    }
    claim.mutate({ telegramInitData: launch, key, password });
  }

  return (
    <AuthPage title={t('portal.claim.title')}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FailureAlert error={openingFailure} />
        <Field
          large
          label={t('signIn.login')}
          name="username"
          autoComplete="username"
          readOnly
          value={login ?? ''}
        />
        <PasswordField
          large
          autoFocus
          label={t('password.new')}
          name="new-password"
          note={t('password.rule', { min: PASSWORD_MIN_LENGTH })}
          autoComplete="new-password"
          value={password}
          error={passwordError}
          required={requiredOf(telegramClaimSchema, typed, 'password')}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        <PasswordField
          large
          label={t('password.repeat')}
          name="new-password-again"
          autoComplete="new-password"
          value={repeat}
          error={repeatError}
          required={requiredOf(REPEAT_PAGE, { repeat }, 'repeat')}
          onChange={(event) => {
            setRepeat(event.target.value);
          }}
        />
        <FailureAlert error={claim.error} />
        <Button type="submit" size="lg" disabled={claim.isPending}>
          {t('portal.claim.submit')}
        </Button>
      </form>
    </AuthPage>
  );
}
