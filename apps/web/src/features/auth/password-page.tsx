import {
  changePasswordSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type ChangePassword,
} from '@sodiq/shared';
import { requiredOf } from '@/components/form/use-record-form';
import { REPEAT_PAGE } from './page-checks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { answerOf } from '@/api/failure';
import { PasswordField } from '@/components/field';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { AuthPage, FRAME_BUTTON_SIZE } from './auth-page';
import { FailureAlert } from '@/components/failure-alert';
import { useWaiting } from './form-helpers';
import {
  PASSWORD_CHANGED_KEY,
  refreshSession,
  sessionQuery,
  STEP_PATH,
  stepOf,
  type Step,
} from './session';
import { rememberTrustAsked } from './trust-asked';
import { useSignOut } from './use-sign-out';
import { telegramLaunchData } from '@/features/portal/telegram';
import { ApiFailure } from '@/api/failure';
import { cn } from 'cn';
import { PANEL } from '@/components/ui/control';

/** The frame of the change by choice: inside the layout, under the account page (task 0.8d). */
function OwnPasswordFrame({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="max-w-sm">
      <PageHeader title={title} breadcrumbs={[{ label: t('account.title'), to: '/account' }]} />
      <p className="mb-4 text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

/**
 * docs/spec/02-roles-and-access.md, Rules: staff must change the password at
 * first sign-in. Edge cases, "Accounts and sign-in": staff change their own
 * password with the current one; passwords have at least eight characters; after
 * a reset the person sees "your password was reset by X".
 *
 * One page for both: forced, while a first or reset password is in use, at
 * `/password` outside the layout; by choice at `/account/password` inside it.
 */
export function PasswordPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: session } = useQuery(sessionQuery);
  // Task 11.46: a forced change keeps its frame after it stood, while the session read again no
  // longer owes it, so "Password changed" stands where the change was made.
  const [wasForced, setWasForced] = useState(false);
  const forced = session?.mustChangePassword === true || wasForced;
  /**
   * What a forced change came to when it did not simply fail with a refusal of its own: it stood
   * (`next` is the step the session owes now), it did not, or the page cannot tell.
   */
  const [outcome, setOutcome] = useState<
    { kind: 'changed'; next: Step } | { kind: 'not_changed' } | { kind: 'not_known' } | null
  >(null);
  const signOut = useSignOut();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [checked, setChecked] = useState(false);
  const [changed, setChanged] = useState(false);

  const change = useMutation({
    mutationFn: (input: ChangePassword) =>
      answerOf(api.POST('/api/auth/password', { body: input })),
    // Task 11.46: an ended session during the forced change lands on sign-in saying the password
    // was not changed (`shell.tsx`).
    meta: forced ? { passwordChange: true } : undefined,
    onSuccess: async () => {
      if (forced) {
        stood(await nextStep());
        return;
      }
      await refreshSession(queryClient);
      // A password change ends the trust of this device; the note about a
      // one-time password at sign-in would name the wrong reason.
      rememberTrustAsked(false);
      setCurrent('');
      setNext('');
      setRepeat('');
      setChecked(false);
      setChanged(true);
    },
    onError: async (error) => {
      // Task 11.4: the change stands; the session owes no step any more. Task 11.35: also when
      // the account already has five chats.
      if (linkRefused(error)) {
        void refreshSession(queryClient);
        return;
      }
      // Task 11.46: no answer, or a fault of the server: the change may have stood. The session
      // read again tells, so a teacher is never told "not changed" of a password that changed.
      if (forced && lostAnswer(error)) {
        try {
          const after = await refreshSession(queryClient);
          if (after === null) {
            setOutcome({ kind: 'not_known' });
          } else if (after.mustChangePassword) {
            setOutcome({ kind: 'not_changed' });
          } else {
            stood(stepOf(after));
          }
        } catch {
          setOutcome({ kind: 'not_known' });
        }
      }
    },
  });

  /** The forced change stood: "Password changed" until Continue, whatever re-checks the route. */
  function stood(next: Step) {
    queryClient.setQueryData(PASSWORD_CHANGED_KEY, true);
    setOutcome({ kind: 'changed', next });
  }

  /** The step the session owes after the change stood; the home page when it cannot be read. */
  async function nextStep(): Promise<Step> {
    try {
      return stepOf(await refreshSession(queryClient));
    } catch {
      return 'none';
    }
  }
  const waiting = useWaiting(change.error);

  // Each field says what to fix as soon as something is typed into it.
  const currentError = checked && current === '' ? t('password.currentMissing') : undefined;
  let nextError: string | undefined;
  if (next !== '' || checked) {
    if (next.length < PASSWORD_MIN_LENGTH) {
      nextError = t('password.tooShort', { min: PASSWORD_MIN_LENGTH });
    } else if (next.length > PASSWORD_MAX_LENGTH) {
      nextError = t('password.tooLong', { max: PASSWORD_MAX_LENGTH });
    } else if (next === current) {
      nextError = t('password.same');
    }
  }
  const repeatError =
    (repeat !== '' || checked) && repeat !== next ? t('password.mismatch') : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setChecked(true);
    setChanged(false);
    setOutcome(null);
    const valid =
      current !== '' &&
      next.length >= PASSWORD_MIN_LENGTH &&
      next.length <= PASSWORD_MAX_LENGTH &&
      next !== current &&
      repeat === next;
    if (valid) {
      // Task 11.4: the forced change in the mini app links the chat (plan of #298, decision 5).
      const launch = forced ? telegramLaunchData() : undefined;
      if (forced) setWasForced(true);
      change.mutate(
        launch === undefined
          ? { currentPassword: current, newPassword: next }
          : { currentPassword: current, newPassword: next, telegramInitData: launch },
      );
    }
  }

  // What the route's body takes, for the red asterisks (task 11.18).
  const typedChange = { currentPassword: current, newPassword: next };

  const Frame = forced ? AuthPage : OwnPasswordFrame;
  // Large on the sign-in frame, the default inside the layout (pull request
  // #80, decision 13).
  const size = forced ? FRAME_BUTTON_SIZE : 'default';

  return (
    <Frame
      title={forced ? t('password.titleForced') : t('password.titleOwn')}
      text={forced ? t('password.textForced') : t('password.othersEnd')}
    >
      {session?.passwordResetBy != null && (
        <Alert className="mb-4">
          <AlertDescription>
            {t('password.resetBy', { name: session.passwordResetBy })}
          </AlertDescription>
        </Alert>
      )}
      {outcome?.kind === 'changed' ? (
        <div className={cn(PANEL, 'grid max-w-md gap-4')}>
          <Alert variant="success" role="status">
            <AlertDescription>
              <span className="block font-semibold">{t('password.changedForced')}</span>
              {t('password.changedForcedText')}
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            size={size}
            autoFocus
            onClick={() => {
              queryClient.removeQueries({ queryKey: PASSWORD_CHANGED_KEY, exact: true });
              void navigate({ to: STEP_PATH[outcome.next] });
            }}
          >
            {t('password.continue')}
          </Button>
        </div>
      ) : (
        <form className={cn(PANEL, 'grid max-w-md gap-4')} onSubmit={submit} noValidate>
          {/* Task 11.46: the account's login beside the new password, so a browser saves the new
            password under the right account. */}
          {session?.login === undefined ? null : (
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={session.login}
              readOnly
              hidden
              data-login-for-password=""
            />
          )}
          {outcome?.kind === 'not_changed' || outcome?.kind === 'not_known' ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                {outcome.kind === 'not_changed' ? t('password.notChanged') : t('password.notKnown')}
              </AlertDescription>
            </Alert>
          ) : null}
          <PasswordField
            label={forced ? t('password.currentOneTime') : t('password.current')}
            name="current-password"
            autoComplete="current-password"
            autoFocus
            large={forced}
            value={current}
            error={currentError}
            required={requiredOf(changePasswordSchema, typedChange, 'currentPassword')}
            onChange={(event) => {
              setCurrent(event.target.value);
            }}
          />
          <PasswordField
            label={t('password.new')}
            name="new-password"
            note={t('password.rule', { min: PASSWORD_MIN_LENGTH })}
            large={forced}
            autoComplete="new-password"
            value={next}
            error={nextError}
            required={requiredOf(changePasswordSchema, typedChange, 'newPassword')}
            onChange={(event) => {
              setNext(event.target.value);
            }}
          />
          <PasswordField
            label={t('password.repeat')}
            name="new-password-again"
            large={forced}
            autoComplete="new-password"
            value={repeat}
            error={repeatError}
            required={requiredOf(REPEAT_PAGE, { repeat }, 'repeat')}
            onChange={(event) => {
              setRepeat(event.target.value);
            }}
          />
          {outcome === null ? (
            <FailureAlert error={change.error ?? signOut.error} />
          ) : (
            <FailureAlert error={signOut.error} />
          )}
          {/* Task 11.4: the password changed, the chat stayed linked to another account; task
            11.35: or the account already has five chats. */}
          {linkRefused(change.error) ? (
            <Link to="/portal" className={buttonVariants({ variant: 'default', size })}>
              {t('portal.telegram.chatLinkedContinue')}
            </Link>
          ) : null}
          {changed && (
            <p role="status" className="text-sm font-medium">
              {t('password.changed')}
            </p>
          )}
          <Button type="submit" size={size} disabled={change.isPending || waiting}>
            {t('password.submit')}
          </Button>
          {forced ? (
            // Somebody whose one-time password is no longer valid can still leave.
            <Button
              type="button"
              variant="ghost"
              size={size}
              disabled={signOut.isPending}
              onClick={() => {
                signOut.mutate();
              }}
            >
              {t('layout.signOut')}
            </Button>
          ) : (
            <Link to="/account" className={buttonVariants({ variant: 'ghost' })}>
              {t('password.back')}
            </Link>
          )}
        </form>
      )}
    </Frame>
  );
}

/** No answer, or a fault of the server: whether the change stood is not known from the answer. */
function lostAnswer(error: unknown): boolean {
  return (
    !(error instanceof ApiFailure) || error.code === 'no_answer' || error.code === 'internal_error'
  );
}

/** Tasks 11.4 and 11.35: the password change stood, and only the chat's link was refused. */
function linkRefused(error: unknown): boolean {
  return (
    error instanceof ApiFailure &&
    (error.code === 'telegram_chat_linked' || error.code === 'telegram_chats_full')
  );
}
