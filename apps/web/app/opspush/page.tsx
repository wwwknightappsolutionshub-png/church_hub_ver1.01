'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { MagicLinkRequestSchema } from '@church-hub/shared-types';
import { requestPlatformMagicLink } from '@/lib/auth-links';
import { checkApiReachable } from '@/lib/api-health';
import { SERVICE_UNAVAILABLE_BANNER } from '@/lib/user-facing-messages';
import { AuthMobileBrand } from '@/components/auth/AuthMobileBrand';
import { AuthSideVisual } from '@/components/auth/AuthSideVisual';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function PlatformSignInPage() {
  const [loading, setLoading] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const { register, handleSubmit, getValues } = useForm<{ email: string }>({
    defaultValues: { email: '' },
  });

  useEffect(() => {
    checkApiReachable().then(setApiOnline);
  }, []);

  const onSubmit = async (data: { email: string }) => {
    const parsed = MagicLinkRequestSchema.safeParse({ email: data.email });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Enter a valid email');
      return;
    }
    setLoading(true);
    const result = await requestPlatformMagicLink(parsed.data.email);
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
          {apiOnline === false ? (
            <p className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
              {SERVICE_UNAVAILABLE_BANNER}
            </p>
          ) : null}

          <h1 className="text-2xl font-semibold tracking-tight">Platform sign-in</h1>
          <p className="mt-2 text-muted-foreground">
            Church_Hub operators only. We email you a one-time link — no password on this page.
          </p>

          {magicSent ? (
            <div className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-5 text-center">
              <Mail className="mx-auto h-8 w-8 text-primary" />
              <p className="mt-3 font-semibold">Check your email</p>
              <p className="mt-1 text-sm text-muted-foreground">
                If a platform account exists for <strong>{getValues('email')}</strong>, we sent a
                sign-in link. It expires in 5 minutes.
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
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium">Work email</label>
                <Input
                  type="email"
                  placeholder="ops@church-hub.example"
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
          )}

          <p className="mt-8 text-center text-sm text-muted-foreground sm:text-left">
            Church staff?{' '}
            <Link href="/shortpush" className="font-medium text-primary hover:underline">
              Tenant sign-in
            </Link>
          </p>
        </div>
      </div>

      <AuthSideVisual variant="login" />
    </div>
  );
}