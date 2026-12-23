'use client';

import { useCallback, useEffect, useState } from 'react';
import { Instagram, Music2, RefreshCw } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getApi, postApi } from '@/lib/api-client';
import { useT } from '@/lib/language-context';
import { cn } from '@/lib/utils';

type Platform = 'instagram' | 'tiktok';
type PlatformStatus = {
  configured: boolean;
  connected: boolean;
  username: string | null;
  followerCount: number | null;
  lastSyncedAt: string | null;
  lastError: string | null;
};

const LABEL: Record<Platform, string> = { instagram: 'Instagram', tiktok: 'TikTok' };

/** Creator's own profile: connect Instagram / TikTok for automatic numbers. */
export function SocialConnectionsCard() {
  const t = useT();
  const [status, setStatus] = useState<Record<Platform, PlatformStatus> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [confirming, setConfirming] = useState<Platform | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getApi<{ platforms: Record<Platform, PlatformStatus> }>('/api/social/status');
      setStatus(result.platforms);
    } catch (error) {
      // Keep whatever was shown before rather than making the card vanish.
      console.error('SOCIAL STATUS LOAD FAILED', error);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Outcome of coming back from Instagram / TikTok (?social=… in the URL).
  // Read once from the address bar — useSearchParams needed a Suspense
  // boundary, which made the card flash while the page re-rendered.
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get('social');
    if (!outcome) return;
    const texts: Record<string, { tone: 'error' | 'success'; text: string }> = {
      connected: { tone: 'success', text: t.socialOutcomeConnected },
      cancelled: { tone: 'error', text: t.socialOutcomeCancelled },
      expired: { tone: 'error', text: t.socialOutcomeExpired },
      no_instagram_page: { tone: 'error', text: t.socialOutcomeNoInstagramPage },
      unavailable: { tone: 'error', text: t.socialOutcomeUnavailable },
      error: { tone: 'error', text: t.socialOutcomeError },
    };
    const detail = new URLSearchParams(window.location.search).get('detail');
    const picked = texts[outcome] ?? texts.error;
    setMessage(outcome === 'error' && detail ? { ...picked, text: `${picked.text} (${detail})` } : picked);
    // Clear it from the address bar so a reload doesn't show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete('social');
    url.searchParams.delete('detail');
    window.history.replaceState(window.history.state, '', url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While loading, hold the card's place (no pop-in / layout jump).
  if (!loaded) {
    return (
      <section id="social" className="panel scroll-mt-6 overflow-hidden" aria-busy="true">
        <div className="border-b border-border px-5 py-4">
          <h2 className="section-heading">{t.socialTitle}</h2>
        </div>
        <div className="space-y-3 px-5 py-4">
          <div className="h-10 animate-pulse rounded-lg bg-muted" />
          <div className="h-10 animate-pulse rounded-lg bg-muted" />
        </div>
      </section>
    );
  }
  // Hidden only when no platform is set up at all.
  // Always shown: platforms not open yet say "Coming soon" instead of disappearing.
  if (!status) return null;

  const run = async (key: string, action: () => Promise<void>) => {
    setMessage(null);
    setBusy(key);
    try {
      await action();
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t.socialOutcomeError });
    } finally {
      setBusy(null);
    }
  };

  const connect = (platform: Platform) => run(`connect-${platform}`, async () => {
    const { url } = await postApi<{ url: string }>('/api/social/connect', { platform });
    window.location.href = url;
  });
  const disconnect = (platform: Platform) => {
    setConfirming(null);
    void run(`disconnect-${platform}`, async () => {
      await postApi('/api/social/disconnect', { platform });
      await load();
    });
  };
  const refresh = () => run('refresh', async () => {
    await postApi('/api/social/refresh', {});
    await load();
  });

  const anyConnected = Object.values(status).some(item => item.connected);

  return (
    <section id="social" className="panel scroll-mt-6 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 className="section-heading">{t.socialTitle}</h2>
        </div>
        {anyConnected && (
          <Button variant="outline" size="sm" className="border-border bg-white" disabled={busy !== null} onClick={() => void refresh()}>
            <RefreshCw className={cn('size-3.5', busy === 'refresh' && 'animate-spin')} />
            {busy === 'refresh' ? t.socialRefreshing : t.socialRefresh}
          </Button>
        )}
      </div>

      {message && (
        <p className={cn(
          'mx-5 mt-4 rounded-lg border px-3 py-2 text-sm font-medium',
          message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-primary/20 bg-primary/10 text-primary',
        )}>
          {message.text}
        </p>
      )}
      <div className="divide-y divide-border">
        {(['instagram', 'tiktok'] as Platform[]).map(platform => {
          const item = status[platform];
          const Icon = platform === 'instagram' ? Instagram : Music2;
          return (
            <div key={platform} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><Icon className="size-4" /></span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold">{LABEL[platform]}</p>
                    {item.connected
                      ? <Badge variant="outline" className="rounded-full border-emerald-200 bg-emerald-50 text-emerald-700">{t.socialConnected}</Badge>
                      : !item.configured && <Badge variant="secondary" className="rounded-full">{t.socialComingSoon}</Badge>}
                  </div>
                  {item.connected ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {[
                        item.username ? `@${item.username.replace(/^@/, '')}` : null,
                        item.followerCount !== null ? t.socialFollowers(item.followerCount.toLocaleString()) : null,
                        item.lastSyncedAt ? t.socialLastSync(new Date(item.lastSyncedAt).toLocaleString()) : t.socialNeverSynced,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  ) : (
                    platform === 'instagram' && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        <details>
                          <summary className="cursor-pointer font-semibold text-primary">{t.socialInstagramHowTo}</summary>
                          <ol className="mt-1 list-decimal space-y-1 pl-4">
                            {t.socialInstagramSteps.map(step => <li key={step}>{step}</li>)}
                          </ol>
                        </details>
                      </div>
                    )
                  )}
                  {item.connected && item.lastError && (
                    <p className="mt-1 text-xs font-medium text-red-700">{t.socialError} {item.lastError}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {item.connected ? (
                  <Button variant="outline" size="sm" className="border-border bg-white" disabled={busy !== null} onClick={() => setConfirming(platform)}>
                    {t.socialDisconnect}
                  </Button>
                ) : item.configured && (
                  <Button size="sm" className="bg-primary text-white" disabled={busy !== null} onClick={() => void connect(platform)}>
                    {t.socialConnect(LABEL[platform])}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={open => { if (!open) setConfirming(null); }}>
        <AlertDialogContent aria-describedby={undefined} className="max-w-sm gap-5 rounded-2xl p-6">
          <AlertDialogTitle className="text-base font-semibold leading-snug">
            {confirming ? t.socialConfirmDisconnect(LABEL[confirming]) : ''}
          </AlertDialogTitle>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="border-border bg-white">{t.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => { if (confirming) disconnect(confirming); }}
            >
              {t.socialDisconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
