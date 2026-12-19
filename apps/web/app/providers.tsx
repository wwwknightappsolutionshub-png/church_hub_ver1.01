'use client';

import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { useEffect, useState } from 'react';
import { AppErrorBoundary } from '@/components/app/AppErrorBoundary';
import { ChurchPwaRegister } from '@/components/church-landing/ChurchPwaRegister';
import { PwaInstallGate } from '@/components/pwa/PwaInstallGate';
import { CookieConsentBanner } from '@/components/privacy/CookieConsentBanner';
import { attachAuthRefreshInterceptor } from '@/lib/auth-refresh';
import { isApiNetworkError } from '@/lib/api-reachability';

let refreshAttached = false;

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!refreshAttached) {
      attachAuthRefreshInterceptor();
      refreshAttached = true;
    }
  }, []);

  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isApiNetworkError(event.reason)) {
        event.preventDefault();
      }
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => window.removeEventListener('unhandledrejection', onUnhandledRejection);
  }, []);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error) => {
            if (isApiNetworkError(error)) return;
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            throwOnError: false,
            retry: (count, error) => {
              if (isApiNetworkError(error)) return false;
              return count < 1;
            },
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
        <AppErrorBoundary>
          <ChurchPwaRegister />
          <PwaInstallGate />
          <CookieConsentBanner />
          {children}
        </AppErrorBoundary>
        <Toaster
          richColors
          position="top-center"
          closeButton
          expand
          visibleToasts={4}
          offset="calc(3.5rem + env(safe-area-inset-top))"
          gap={10}
          toastOptions={{
            duration: 4500,
            classNames: {
              toast: 'churchhub-toast group',
              title: 'churchhub-toast-title',
              description: 'churchhub-toast-description',
              success: 'churchhub-toast-success',
              error: 'churchhub-toast-error',
              closeButton: 'churchhub-toast-close',
            },
          }}
          style={{ zIndex: 9999 }}
        />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
