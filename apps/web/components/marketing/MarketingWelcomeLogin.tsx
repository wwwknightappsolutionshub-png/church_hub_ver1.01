'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { APP_PATHS } from '@/lib/app-paths';
import { publicApi, readWelcomeGateClient } from '@/lib/public-api';
import { WelcomeBackLoginTrigger } from '@/components/marketing/WelcomeBackLoginModal';

const WelcomeBackLoginModal = dynamic(
  () =>
    import('@/components/marketing/WelcomeBackLoginModal').then((m) => m.WelcomeBackLoginModal),
  { ssr: false, loading: () => null },
);

export function MarketingWelcomeLogin({ iconClassName }: { iconClassName?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const onOpen = useCallback(async () => {
    const cached = readWelcomeGateClient();
    if (cached) {
      const qs = cached.churchSlug
        ? `?${new URLSearchParams({ church: cached.churchSlug })}`
        : '';
      router.push(`${APP_PATHS.signIn}${qs}`);
      return;
    }
    try {
      const { data } = await publicApi.get<{
        email: string | null;
        churchSlug: string | null;
      }>('/auth/welcome-back/prefill');
      if (data.email) {
        const qs = data.churchSlug
          ? `?${new URLSearchParams({ church: data.churchSlug })}`
          : '';
        router.push(`${APP_PATHS.signIn}${qs}`);
        return;
      }
    } catch {
      /* open modal */
    }
    setOpen(true);
  }, [router]);

  return (
    <>
      <WelcomeBackLoginTrigger className={iconClassName} onOpen={() => void onOpen()} />
      <WelcomeBackLoginModal open={open} onOpenChange={setOpen} />
    </>
  );
}