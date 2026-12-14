'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { AppProvider } from '@/lib/app-context';
import { AuthGate } from '@/components/auth-gate';
import { PushSubscriptionManager } from '@/components/push-subscription-manager';
import { LanguageProvider } from '@/lib/language-context';
import { ToastProvider } from '@/components/portal/ui';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <AppProvider>
          <PushSubscriptionManager />
          <ToastProvider>
            <AuthGate>{children}</AuthGate>
          </ToastProvider>
        </AppProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
