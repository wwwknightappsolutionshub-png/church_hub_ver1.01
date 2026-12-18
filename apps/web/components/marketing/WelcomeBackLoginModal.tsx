'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, LogIn } from 'lucide-react';
import { APP_PATHS } from '@/lib/app-paths';
import { getLastChurchSlug } from '@/lib/church-slug';
import { publicApi, storeWelcomeGateClient } from '@/lib/public-api';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function WelcomeBackLoginModal({ open, onOpenChange }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const honeypot = String(new FormData(form).get('companyWebsite') ?? '');
      const churchSlug = getLastChurchSlug();
      const { data } = await publicApi.post<{ allowed: boolean }>(
        '/auth/welcome-back/probe',
        {
          email: normalized,
          companyWebsite: honeypot,
          ...(churchSlug ? { churchSlug } : {}),
        },
        { withCredentials: true },
      );
      onOpenChange(false);
      setEmail('');
      if (data.allowed) {
        storeWelcomeGateClient(normalized, churchSlug);
        const qs = churchSlug ? `?${new URLSearchParams({ church: churchSlug })}` : '';
        router.push(`${APP_PATHS.signIn}${qs}`);
        return;
      }
      router.push('/');
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 429) {
        setError('Too many attempts. Try again later.');
        return;
      }
      setError('Could not continue. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-xl">
            <LogIn className="h-5 w-5 text-primary" aria-hidden />
            Welcome Back
          </DialogTitle>
          <DialogDescription>Enter your email to continue to sign-in.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <div className="hidden" aria-hidden>
            <Label htmlFor="companyWebsite">Company website</Label>
            <Input id="companyWebsite" name="companyWebsite" tabIndex={-1} autoComplete="off" />
          </div>
          <div>
            <Label htmlFor="welcome-email">Email</Label>
            <Input
              id="welcome-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value.replace(/[^\x20-\x7E]/g, ''))}
              placeholder="you@church.org"
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" className="w-full gap-2" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Continue
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WelcomeBackLoginTrigger({
  className,
  onOpen,
}: {
  className?: string;
  onOpen: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label="Sign in"
      onClick={onOpen}
    >
      <LogIn className="h-5 w-5" />
    </Button>
  );
}