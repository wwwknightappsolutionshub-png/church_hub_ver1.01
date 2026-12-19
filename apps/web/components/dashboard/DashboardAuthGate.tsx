'use client';

import { useEnsureAuth } from '@/lib/hooks/use-ensure-auth';
import Link from 'next/link';
import { Loader2, LogIn, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { authGateView } from '@/lib/user-facing-messages';

export function DashboardAuthGate({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, gate, retry } = useEnsureAuth();
  const view = gate ?? authGateView('sign_in_required');

  if (!ready) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-[min(70vh,32rem)] items-center justify-center p-6">
        <Card className="w-full max-w-md border-border/80 shadow-md">
          <CardHeader className="space-y-3 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Sparkles className="h-6 w-6" aria-hidden />
            </div>
            <CardTitle className="font-heading text-xl">{view.title}</CardTitle>
            <CardDescription className="text-sm leading-relaxed text-muted-foreground">
              {view.body}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            {view.showRetry ? (
              <Button
                type="button"
                variant="outline"
                className="sm:min-w-[7.5rem]"
                onClick={() => retry()}
              >
                <RefreshCw className="mr-2 h-4 w-4" />
                Try again
              </Button>
            ) : null}
            <Button asChild className="sm:min-w-[7.5rem]">
              <Link href="/shortpush">
                <LogIn className="mr-2 h-4 w-4" />
                Sign in
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}