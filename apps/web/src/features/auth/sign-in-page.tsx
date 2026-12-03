import { passwordSignInSchema, type SignIn } from '@sodiq/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';
import { Field, PasswordField } from '@/components/field';
import { requiredOf } from '@/components/form/use-record-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CHECKBOX, CHECKBOX_TARGET } from '@/components/ui/control';
import { AuthPage } from './auth-page';
import { FailureAlert } from '@/components/failure-alert';
import { loginOf, useWaiting } from './form-helpers';
import { keepSession, STEP_PATH, stepOf } from './session';
import { rememberTrustAsked } from './trust-asked';

/**
 * docs/spec/02-roles-and-access.md, Rules: staff sign in with login and
 * password. Edge cases, "Accounts and sign-in": the "Trust this device"
 * switch is off by default and carries its note.
 */
export function SignInPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { reason } = useSearch({ from: '/sign-in' });
  const trustId = useId();
  const trustBoxId = useId();

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [trust, setTrust] = useState(false);
  const [checked, setChecked] = useState(false);

  const signIn = useMutation({
    mutationFn: (input: SignIn) => answerOf(api.POST('/api/auth/sign-in', { body: input })),
    onSuccess: (answer) => {
      rememberTrustAsked(trust);
      const session = keepSession(queryClient, answer);
      void navigate({ to: STEP_PATH[stepOf(session)] });
    },
  });
  const waiting = useWaiting(signIn.error);

  // Task 11.46: the spaces around a login are dropped and it is made lower case, as every
  // login is (a phone may capitalise its first letter); the server compares exactly.
  const typedLogin = loginOf(login);
  const loginError = checked && typedLogin === '' ? t('signIn.loginMissing') : undefined;
  const passwordError = checked && password === '' ? t('signIn.passwordMissing') : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setChecked(true);
    if (typedLogin === '' || password === '') {
      return;
    }
    // The switch is sent only when it is on.
    signIn.mutate(
      trust ? { login: typedLogin, password, trustDevice: true } : { login: typedLogin, password },
    );
  }

  return (
    <AuthPage title={t('signIn.title')}>
      {reason === 'ended' && signIn.error === null && (
        <Alert>
          <AlertDescription>{t('signIn.sessionEnded')}</AlertDescription>
        </Alert>
      )}
      {reason === 'password_not_changed' && signIn.error === null && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{t('signIn.passwordNotChanged')}</AlertDescription>
        </Alert>
      )}
      {reason === 'signed_out' && signIn.error === null && (
        <Alert variant="success" role="status">
          <AlertDescription>{t('signIn.signedOut')}</AlertDescription>
        </Alert>
      )}
      {reason === 'password_changed' && signIn.error === null && (
        <Alert variant="success" role="status">
          <AlertDescription>{t('signIn.passwordChanged')}</AlertDescription>
        </Alert>
      )}
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <Field
          large
          label={t('signIn.login')}
          name="login"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          maxLength={100}
          value={login}
          error={loginError}
          required={requiredOf(passwordSignInSchema, { login, password }, 'login')}
          onChange={(event) => {
            setLogin(event.target.value);
          }}
        />
        <PasswordField
          large
          label={t('signIn.password')}
          name="password"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          required={requiredOf(passwordSignInSchema, { login, password }, 'password')}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        <div className="grid gap-1">
          {/* The label is tied to the input by its id as well (issue #39, hand test
              of 13 October 2026, finding 32: announced as "on"). */}
          <label htmlFor={trustBoxId} className={`${CHECKBOX_TARGET} text-sm font-medium`}>
            <input
              id={trustBoxId}
              name="trustDevice"
              type="checkbox"
              className={CHECKBOX}
              checked={trust}
              aria-describedby={trustId}
              onChange={(event) => {
                setTrust(event.target.checked);
              }}
            />
            {t('signIn.trust')}
          </label>
          <p id={trustId} className="text-xs text-muted-foreground">
            {t('signIn.trustNote')}
          </p>
        </div>
        <FailureAlert error={signIn.error} />
        <Button type="submit" size="lg" disabled={signIn.isPending || waiting}>
          {t('signIn.submit')}
        </Button>
      </form>
      {/* docs/design-system.md, This app, Sign-in: under the large button (task 2.3c-2). */}
      <Link to="/forgot-password" className="text-link justify-self-start">
        {t('signIn.forgot')}
      </Link>
    </AuthPage>
  );
}
