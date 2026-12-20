'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Mail } from 'lucide-react';
import { requestMagicLink, requestPasswordReset } from '@/lib/auth-links';
import { getLastChurchSlug } from '@/lib/church-slug';
import { AuthMobileBrand } from '@/components/auth/AuthMobileBrand';
import { AuthSideVisual } from '@/components/auth/AuthSideVisual';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Mode = 'reset' | 'magic';

function useForgotSearchParams() {
  const [church, setChurch] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('reset');
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setChurch(sp.get('church'));
    if (sp.get('mode') === 'magic') setMode('magic');
  }, []);
  return { churchFromUrl: church, initialMode: mode };
}

export default function ForgotPasswordPage() {
  const { churchFromUrl, initialMode } = useForgotSearchParams();
  const [mode, setMode] = useState<Mode>('reset');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [churchSlug, setChurchSlug] = useState<string | null>(null);
  const [workspaceChoices, setWorkspaceChoices] = useState<
    Array<{ slug: string; name: string }> | null
  >(null);
  const { register, handleSubmit, getValues } = useForm<{ email: string }>({
    defaultValues: { email: '' },
  });

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const fromQuery = churchFromUrl?.trim().toLowerCase() || null;
    if (fromQuery) {
      setChurchSlug(fromQuery);
      return;
    }
    setChurchSlug(getLastChurchSlug());
  }, [churchFromUrl]);

  const sendLink = async (email: string, slug: string | null | undefined) => {
    const resolved =
      slug?.trim().toLowerCase() ||
      churchFromUrl?.trim().toLowerCase() ||
      churchSlug?.trim().toLowerCase() ||
      getLastChurchSlug();
    return mode === 'reset'
      ? await requestPasswordReset(email, resolved)
      : await requestMagicLink(email, resolved);
  };

  const onSubmit = async (data: { email: string }) => {
    setLoading(true);
    const result = await sendLink(data.email.trim(), churchSlug);
    setLoading(false);
    if (!result.ok && result.workspaceRequired && result.workspaces?.length) {
      setWorkspaceChoices(result.workspaces);
      toast.message('Choose your church workspace');
      return;
    }
    setWorkspaceChoices(null);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    setSent(true);
    toast.success(result.message);
  };

  const pickWorkspace = async (slug: string) => {
    const email = getValues('email').trim();
    if (!email) return;
    setChurchSlug(slug);
    setLoading(true);
    const result = await sendLink(email, slug);
    setLoading(false);
    setWorkspaceChoices(null);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    setSent(true);
    toast.success(result.message);
  };

  const backToSignInHref = churchSlug
    ? `/shortpush?church=${encodeURIComponent(churchSlug)}`
    : churchFromUrl
      ? `/shortpush?church=${encodeURIComponent(churchFromUrl)}`
      : '/shortpush';

  return (
    <div className="flex min-h-[100dvh] flex-col lg:flex-row">
      <AuthMobileBrand />

      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-background p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 lg:min-h-[100dvh]">
        <div className="w-full max-w-md">
          <Link
            href={backToSignInHref}
            className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to sign in
          </Link>

          <h1 className="text-2xl font-bold">
            {mode === 'reset' ? 'Forgot password' : 'Magic sign-in'}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {mode === 'reset'
              ? 'Enter your account email and we will send a link to set a new password.'
              : 'Enter your account email and we will send a one-time link to sign in.'}
          </p>

          <div className="mt-4 flex gap-2 rounded-lg border bg-muted/40 p-1">
            <button
              type="button"
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition ${
                mode === 'reset' ? 'bg-background shadow-sm' : 'text-muted-foreground'
              }`}
              onClick={() => {
                setMode('reset');
                setSent(false);
                setWorkspaceChoices(null);
              }}
            >
              Reset password
            </button>
            <button
              type="button"
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition ${
                mode === 'magic' ? 'bg-background shadow-sm' : 'text-muted-foreground'
              }`}
              onClick={() => {
                setMode('magic');
                setSent(false);
                setWorkspaceChoices(null);
              }}
            >
              Magic link
            </button>
          </div>

          {sent ? (
            <div
              className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm"
              role="status"
            >
              <p className="font-semibold text-foreground">Check your email</p>
              <p className="mt-2 text-muted-foreground">
                If an account exists for <strong>{getValues('email')}</strong>, we sent a link.
                It expires in {mode === 'magic' ? '5' : '45'} minutes and can only be used once.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-4 w-full"
                onClick={() => setSent(false)}
              >
                Send again
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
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
              <Button type="submit" className="w-full shadow-brand" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Mail className="mr-2 h-4 w-4" />
                    {mode === 'reset' ? 'Send reset link' : 'Send sign-in link'}
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </div>

      <AuthSideVisual variant="login" />
    </div>
  );
}