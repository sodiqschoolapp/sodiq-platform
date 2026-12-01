import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  telegramClaimSchema,
  type TelegramClaim,
} from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';
import { FailureAlert } from '@/components/failure-alert';
import { Field, PasswordField } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { Button } from '@/components/ui/button';
import { AuthPage } from '@/features/auth/auth-page';
import { REPEAT_PAGE } from '@/features/auth/page-checks';
import { keepSession } from '@/features/auth/session';
import { telegramLaunchData } from './telegram';

/**
 * Task 11.36: the mini app's "Choose your password" page that the bot's button opens
 * (`MINI_APP_CLAIM_PATH`; `10`, Signing up through the bot, step 7): the login filled in and read
 * only, the new password twice with the eye and the rule shown. Saving sets the password, links
 * the chat and opens the parent's pages. The key and the login come in the address; the server
 * sets the password of the key's account only (plan of #424, decision 6). Opened outside
 * Telegram, or without a key, it says to open it from the bot.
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
    <AuthPage title={t('portal.claim.title')} text={t('portal.claim.text')}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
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
