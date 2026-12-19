'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { APP_PATHS } from '@/lib/app-paths';

/** Legacy `/dashboard/admin` → obscured redirect shell. */
export default function LegacyAdminRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(APP_PATHS.dashboardLegacyAdmin);
  }, [router]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Redirecting" />
    </div>
  );
}