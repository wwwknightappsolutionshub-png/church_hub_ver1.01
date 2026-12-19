'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { isApiNetworkError } from '@/lib/api-reachability';
import { SERVICE_UNAVAILABLE_BANNER } from '@/lib/user-facing-messages';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[dashboard]', error);
  }, [error]);

  const unreachable = isApiNetworkError(error);

  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="font-heading text-xl font-bold">
        {unreachable ? 'We will be right with you' : 'Something went wrong'}
      </h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {unreachable
          ? SERVICE_UNAVAILABLE_BANNER
          : 'This screen hit an unexpected problem. Try again or return to your dashboard home.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={() => reset()}>
          Try again
        </Button>
        <Button type="button" variant="secondary" asChild>
          <Link href="/dashboard">Dashboard home</Link>
        </Button>
      </div>
    </div>
  );
}