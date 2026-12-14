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
      router.push(APP_PATHS.signIn);
      return;
    }
    try {
      const { data } = await publicApi.get<{ email: string | null }>('/auth/welcome-back/prefill');
      if (data.email) {
        router.push(APP_PATHS.signIn);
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