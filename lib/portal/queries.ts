'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApi } from '@/lib/api-client';
import { useUiStore } from '@/lib/ui-store';
import type { LeaderboardResponse } from '@/lib/portal/leaderboard';
import type { Balance, WithdrawalRow } from '@/lib/portal/earnings';
import type { MediaKit } from '@/lib/portal/media-kit';

// Client data for the creator portal's server routes.

export type AiInsight = {
  persona_title: string | null;
  persona_text: string | null;
  locations_title: string | null;
  locations_text: string | null;
  keywords: string[];
  strengths: string[];
  audience_source: string | null;
  generated_at: string;
};

export type MessageThread = { campaignId: string; creatorId: string; lastAt: string; lastBody: string; unread: number };

function useSignedIn() {
  const { authHydrated, isAuthenticated } = useUiStore();
  return authHydrated && isAuthenticated;
}

export function useLeaderboard() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ['portal', 'leaderboard'],
    queryFn: () => getApi<LeaderboardResponse>('/api/portal/leaderboard'),
    enabled,
  });
}

export function useBalance() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ['portal', 'balance'],
    queryFn: () => getApi<{ balance: Balance; withdrawals: WithdrawalRow[] }>('/api/portal/withdrawals'),
    enabled,
  });
}

export function useAiInsight() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ['portal', 'ai-insight'],
    queryFn: () => getApi<{ insight: AiInsight | null; configured: boolean }>('/api/portal/ai-insights'),
    enabled,
  });
}

export function useMediaKit() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ['portal', 'media-kit'],
    queryFn: () => getApi<{ settings: { public: boolean; slug: string; saved: boolean }; kit: MediaKit | null }>('/api/portal/media-kit'),
    enabled,
  });
}

export function useMessageThreads() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ['portal', 'threads'],
    queryFn: () => getApi<{ threads: MessageThread[] }>('/api/portal/messages'),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useInvalidatePortal() {
  const client = useQueryClient();
  return (key?: string) => client.invalidateQueries({ queryKey: key ? ['portal', key] : ['portal'] });
}
