'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  applyAuthSessionFromApi,
  consumeCachedPostLoginPath,
} from '@/lib/apply-auth-session';
import { markSkipDashboardSplash } from '@/lib/dashboard-splash';
import { LoginCredentialsSchema, MagicLinkRequestSchema } from '@church-hub/shared-types';
import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { loginWithCredentials, verifyLogin2fa, isLogin2faChallenge, isLoginSuccess } from '@/lib/auth-login';
import { requestMagicLink } from '@/lib/auth-links';
import { api } from '@/lib/api';
import { getLastChurchSlug } from '@/lib/church-slug';
import {
  consumeSkipWelcomePrefillOnSignIn,
  publicApi,
  readWelcomeGateClient,
} from '@/lib/public-api';
import { checkApiReachable } from '@/lib/api-health';
import { apiErrorMessage } from '@/lib/api-errors';
import { SERVICE_UNAVAILABLE_BANNER } from '@/lib/user-facing-messages';
import { storeTrialRegisterPrefill } from '@/lib/marketing-trial';
import { AuthMobileBrand } from '@/components/auth/AuthMobileBrand';
import { AuthSideVisual } from '@/components/auth/AuthSideVisual';
import { LoginTestAccountsPanel } from '@/components/auth/LoginTestAccountsPanel';
import { showLoginTestAccounts } from '@/lib/auth-test-logins';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type LoginMode = 'password' | 'magic';

type TwoFaState = {
  challengeId: string;
  email: string;
};

function useLoginSearchParams() {
  const [params, setParams] = useState({
    church: null as string | null,
    justRegistered: false,
    portalCreated: false,
    email: null as string | null,
    trial: null as string | null,
    mode: 'password' as LoginMode,
    idle: false,
  });
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setParams({
      church: sp.get('church'),
      justRegistered: sp.get('registered') === '1',
      portalCreated: sp.get('portal') === '1',
      email: sp.get('email'),
      trial: sp.get('trial'),
      mode: sp.get('mode') === 'magic' ? 'magic' : 'password',
      idle: sp.get('reason') === 'idle',
    });
  }, []);
  return params;
}


export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    church: churchFromUrl,
    justRegistered,
    portalCreated,
    email: emailFromRegistration,
    trial: trialToken,
    mode: modeFromUrl,
    idle: signedOutIdle,
  } = useLoginSearchParams();
  const [mode, setMode] = useState<LoginMode>('password');
  const [loading, setLoading] = useState(false);
  const [trialLoading, setTrialLoading] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [twoFa, setTwoFa] = useState<TwoFaState | null>(null);
  const [otp, setOtp] = useState('');
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [loginChurchSlug, setLoginChurchSlug] = useState<string | null>(null);
  /** Magic link only: slug from ?church= or explicit workspace pick — not welcome-back prefill. */
  const [magicChurchSlug, setMagicChurchSlug] = useState<string | null>(null);
  const [workspaceChoices, setWorkspaceChoices] = useState<
    Array<{ slug: string; name: string }> | null
  >(null);
  const [pendingPassword, setPendingPassword] = useState<string | null>(null);
  const { register, handleSubmit, setValue, getValues } = useForm<{
    email: string;
    password: string;
  }>({
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    checkApiReachable().then(setApiOnline);
  }, []);

  useEffect(() => {
    setMode(modeFromUrl);
  }, [modeFromUrl]);

  useEffect(() => {
    if (emailFromRegistration) {
      setValue('email', emailFromRegistration);
    }
  }, [emailFromRegistration, setValue]);

  useEffect(() => {
    if (emailFromRegistration) return;
    if (signedOutIdle || consumeSkipWelcomePrefillOnSignIn()) return;
    const cached = readWelcomeGateClient();
    const churchFromQuery = churchFromUrl?.trim().toLowerCase() || null;
    if (cached) {
      setValue('email', cached.email);
      if (cached.churchSlug && !churchFromQuery) setLoginChurchSlug(cached.churchSlug);
      return;
    }
    let cancelled = false;
    void publicApi
      .get<{ email: string | null; churchSlug: string | null }>('/auth/welcome-back/prefill')
      .then(({ data }) => {
        if (cancelled) return;
        if (data.email) setValue('email', data.email);
        if (data.churchSlug && !churchFromQuery) setLoginChurchSlug(data.churchSlug);
      });
    return () => {
      cancelled = true;
    };
  }, [churchFromUrl, emailFromRegistration, signedOutIdle, setValue]);

  useEffect(() => {
    if (loginChurchSlug || !churchFromUrl) return;
    setLoginChurchSlug(churchFromUrl.trim().toLowerCase());
  }, [churchFromUrl, loginChurchSlug]);

  useEffect(() => {
    if (churchFromUrl?.trim()) {
      setMagicChurchSlug(churchFromUrl.trim().toLowerCase());
    }
  }, [churchFromUrl]);

  useEffect(() => {
    if (!signedOutIdle) return;
    toast.message('Signed out due to inactivity', {
      description: 'Please sign in again to continue.',
    });
  }, [signedOutIdle]);

  useEffect(() => {
    if (!trialToken) return;
    let cancelled = false;
    setTrialLoading(true);
    api
      .get<{ email: string; firstName: string; lastName: string }>(
        `/marketing/trial-access/${encodeURIComponent(trialToken)}`,
      )
      .then(({ data }) => {
        if (cancelled) return;
        setValue('email', data.email);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(apiErrorMessage(err, 'Could not load trial access'));
      })
      .finally(() => {
        if (!cancelled) setTrialLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trialToken, setValue]);

  const completeLogin = async (mustChangePassword?: boolean) => {
    if (mustChangePassword) {
      toast.message('Please set a new password to continue');
      router.push('/dashboard/change-password');
      return;
    }
    queryClient.clear();
    markSkipDashboardSplash();
    toast.success('Welcome back', {
      description: 'Opening your church workspace…',
      duration: 2200,
    });
    const cachedPath = consumeCachedPostLoginPath();
    if (cachedPath) {
      router.push(cachedPath);
      return;
    }
    try {
      const path = await applyAuthSessionFromApi();
      router.push(path);
    } catch {
      router.push('/dashboard');
    }
  };

  const showTestLogins = showLoginTestAccounts();

  const onPasswordSubmit = async (data: { email: string; password: string }) => {
    setLoading(true);

    if (trialToken) {
      try {
        const { data: redeemed } = await api.post<{
          email: string;
          firstName: string;
          lastName: string;
          redirectTo: string;
        }>('/marketing/trial-access/redeem', {
          token: trialToken,
          password: data.password,
        });
        storeTrialRegisterPrefill({
          email: redeemed.email,
          firstName: redeemed.firstName,
          lastName: redeemed.lastName,
        });
        toast.success('Trial access verified');
        router.push('/comein');
      } catch (err) {
        toast.error(apiErrorMessage(err, 'Could not verify trial password'));
      } finally {
        setLoading(false);
      }
      return;
    }

    const parsed = LoginCredentialsSchema.safeParse(data);
    if (!parsed.success) {
      setLoading(false);
      toast.error(parsed.error.issues[0]?.message ?? 'Enter a valid email and password');
      return;
    }

    const churchSlug =
      loginChurchSlug?.trim().toLowerCase() ||
      churchFromUrl?.trim().toLowerCase() ||
      getLastChurchSlug();
    const result = await loginWithCredentials(
      parsed.data.email,
      parsed.data.password,
      churchSlug,
    );
    setLoading(false);
    if (!result.ok && result.workspaceRequired && result.workspaces?.length) {
      setWorkspaceChoices(result.workspaces);
      setPendingPassword(parsed.data.password);
      toast.message('Choose your church workspace');
      return;
    }
    setWorkspaceChoices(null);
    setPendingPassword(null);
    if (isLogin2faChallenge(result)) {
      setTwoFa({ challengeId: result.challengeId, email: result.email });
      setOtp('');
      toast.message(result.message ?? 'Enter the verification code we emailed you');
      return;
    }
    if (isLoginSuccess(result)) {
      void completeLogin(result.mustChangePassword);
      return;
    }

    if (result.clearPassword) {
      setValue('password', '');
    }

    toast.error(result.message);
  };

  const pickWorkspace = async (slug: string) => {
    const email = getValues('email').trim();
    if (!email) return;
    setLoginChurchSlug(slug);
    if (mode === 'magic') {
      setMagicChurchSlug(slug);
      setLoading(true);
      const result = await requestMagicLink(email, slug);
      setLoading(false);
      setWorkspaceChoices(null);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setMagicSent(true);
      toast.success(result.message);
      return;
    }
    const password = pendingPassword ?? getValues('password');
    if (!password) return;
    setLoading(true);
    const result = await loginWithCredentials(email, password, slug);
    setLoading(false);
    setWorkspaceChoices(null);
    setPendingPassword(null);
    if (isLogin2faChallenge(result)) {
      setTwoFa({ challengeId: result.challengeId, email: result.email });
      setOtp('');
      toast.message(result.message ?? 'Enter the verification code we emailed you');
      return;
    }
    if (isLoginSuccess(result)) {
      void completeLogin(result.mustChangePassword);
      return;
    }
    if (!result.ok && result.workspaceRequired && result.workspaces?.length) {
      setWorkspaceChoices(result.workspaces);
      setPendingPassword(password);
      toast.message('Choose your church workspace');
      return;
    }
    if (result.clearPassword) setValue('password', '');
    if (!result.ok) toast.error(result.message);
  };

  const onTwoFaSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!twoFa) return;
    setLoading(true);
    const result = await verifyLogin2fa(twoFa.challengeId, otp);
    setLoading(false);
    if (isLoginSuccess(result)) {
      setTwoFa(null);
      void completeLogin(result.mustChangePassword);
      return;
    }
    if (!result.ok) {
      toast.error(result.message);
    }
  };

  const onMagicSubmit = async (data: { email: string }) => {
    const parsed = MagicLinkRequestSchema.safeParse({ email: data.email });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Enter a valid email');
      return;
    }
    setLoading(true);
    const churchSlug = magicChurchSlug?.trim().toLowerCase() || undefined;
    const result = await requestMagicLink(parsed.data.email, churchSlug);
    setLoading(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    setMagicSent(true);
    toast.success(result.message);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col lg:flex-row">
      <AuthMobileBrand />

      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-background p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 lg:min-h-[100dvh]">
        <div className="w-full max-w-md text-center sm:text-left">
          <h1 className="text-2xl font-bold">
            {trialToken
              ? 'Continue your Church_Hub trial'
              : twoFa
                ? 'Verify sign-in'
                : 'Welcome back'}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {trialToken
              ? 'Enter the temporary password from your email to open registration.'
              : twoFa
                ? `Enter the 6-digit code we sent to ${twoFa.email}`
                : mode === 'magic'
                  ? 'We will email you a one-time sign-in link'
                  : 'Sign in to your church workspace'}
          </p>
          {apiOnline === false ? (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
            >
              {SERVICE_UNAVAILABLE_BANNER}
            </div>
          ) : null}
          {justRegistered && (
            <div
              className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm"
              role="status"
            >
              <p className="font-semibold text-foreground">Registration successful!</p>
              {portalCreated ? (
                <p className="mt-2 text-muted-foreground">
                  Check your registered email
                  {emailFromRegistration ? (
                    <>
                      {' '}
                      (<strong>{emailFromRegistration}</strong>)
                    </>
                  ) : null}{' '}
                  for your <strong>temporary password</strong>, then sign in below.
                </p>
              ) : (
                <p className="mt-2 text-muted-foreground">
                  Thank you for registering. Sign in below when your church team has set up your
                  account, or check your email for next steps.
                </p>
              )}
            </div>
          )}

          {!trialToken && !twoFa ? (
            <div className="mt-6 flex gap-2 rounded-lg border bg-muted/40 p-1">
              <button
                type="button"
                className={cn(
                  'flex-1 rounded-md px-3 py-2 text-sm font-medium transition',
                  mode === 'password' ? 'bg-background shadow-sm' : 'text-muted-foreground',
                )}
                onClick={() => {
                  setMode('password');
                  setMagicSent(false);
                }}
              >
                Password
              </button>
              <button
                type="button"
                className={cn(
                  'flex-1 rounded-md px-3 py-2 text-sm font-medium transition',
                  mode === 'magic' ? 'bg-background shadow-sm' : 'text-muted-foreground',
                )}
                onClick={() => {
                  setMode('magic');
                  setMagicSent(false);
                }}
              >
                Magic link
              </button>
            </div>
          ) : null}

          {twoFa ? (
            <form onSubmit={onTwoFaSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium">Verification code</label>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  minLength={6}
                  maxLength={6}
                />
              </div>
              <Button type="submit" className="w-full shadow-brand" disabled={loading || otp.length !== 6}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  <>
                    Verify and continue
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  setTwoFa(null);
                  setOtp('');
                }}
              >
                Back to sign in
              </Button>
            </form>
          ) : mode === 'magic' && !trialToken ? (
            magicSent ? (
              <div className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-5 text-center">
                <Mail className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-3 font-semibold">Check your email</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  If an account exists for <strong>{getValues('email')}</strong>, we sent a
                  one-time sign-in link (or numbered options if you use the same email at more than
                  one church). Links expire in 5 minutes.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4"
                  onClick={() => setMagicSent(false)}
                >
                  Use a different email
                </Button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit(onMagicSubmit)}
                className="auth-sign-in-form mt-6 space-y-4"
              >
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Email</label>
                  <Input
                    type="email"
                    placeholder="you@yourchurch.org"
                    autoComplete="email"
                    {...register('email')}
                    required
                  />
                </div>
                <Button type="submit" className="w-full shadow-brand" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      Email me a sign-in link
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>
            )
          ) : (
            <form
              onSubmit={handleSubmit(onPasswordSubmit)}
              className="auth-sign-in-form mt-6 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-sm font-medium">Email</label>
                <Input
                  type="email"
                  placeholder="you@yourchurch.org"
                  autoComplete="username"
                  {...register('email')}
                  required
                  readOnly={Boolean(trialToken)}
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <label className="block text-sm font-medium">
                    {trialToken ? 'Temporary password' : 'Password'}
                  </label>
                  {!trialToken ? (
                    <Link
                      href={
                        loginChurchSlug || churchFromUrl
                          ? `/thanksforhelp?church=${encodeURIComponent(
                              (loginChurchSlug || churchFromUrl)!,
                            )}`
                          : '/thanksforhelp'
                      }
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  ) : null}
                </div>
                <Input
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  {...register('password')}
                  required
                />
              </div>
              {workspaceChoices?.length ? (
                <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-sm font-medium">Select your church</p>
                  {workspaceChoices.map((w) => (
                    <Button
                      key={w.slug}
                      type="button"
                      variant="outline"
                      className="w-full justify-start"
                      disabled={loading}
                      onClick={() => void pickWorkspace(w.slug)}
                    >
                      {w.name}
                    </Button>
                  ))}
                </div>
              ) : null}
              <Button
                type="submit"
                className="w-full shadow-brand"
                disabled={loading || trialLoading}
              >
                {loading || trialLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {trialToken ? 'Verifying…' : 'Signing in…'}
                  </>
                ) : (
                  <>
                    {trialToken ? 'Continue to register' : 'Sign in'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}

          {showTestLogins && !trialToken && mode === 'password' && !twoFa ? (
            <LoginTestAccountsPanel
              onUseAccount={(email, password) => {
                setValue('email', email);
                setValue('password', password);
              }}
            />
          ) : null}

          {!trialToken ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              No account?{' '}
              <Link href="/comein" className="font-medium text-primary hover:underline">
                Start free trial
              </Link>
            </p>
          ) : null}
        </div>
      </div>

      <AuthSideVisual variant="login" />
    </div>
  );
}
