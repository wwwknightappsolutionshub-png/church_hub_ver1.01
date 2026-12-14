'use client';

import { useEnsureAuth } from '@/lib/hooks/use-ensure-auth';
import Link from 'next/link';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function DashboardAuthGate({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, authHint, retry } = useEnsureAuth();

  if (!ready) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-lg font-medium">Sign in to load live data</p>
        <p className="max-w-md text-sm text-muted-foreground">
          {authHint ?? 'Sign in to access your church workspace.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => retry()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
          <Button asChild>
            <Link href="/shortpush">Sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
