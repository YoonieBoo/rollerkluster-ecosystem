'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Instagram, Music2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getApi, postApi } from '@/lib/api-client';
import { useT } from '@/lib/language-context';
import { cn } from '@/lib/utils';

type Platform = 'instagram' | 'tiktok';
type PlatformStatus = { configured: boolean; connected: boolean };

// Asked at most once per browser session; after "Not now" the page shows a
// small warning with a way back to the pop-up instead.
const DISMISSED_KEY = 'rk-connect-prompt-dismissed';
const RELOADED_KEY = 'rk-approved-content-synced';

/**
 * Approved content: if the creator hasn't connected Instagram or TikTok, ask
 * them to (pop-up), and warn that views and likes won't update on their own
 * if they don't.
 */
export function ConnectAccountsPrompt() {
  const t = useT();
  const [status, setStatus] = useState<Record<Platform, PlatformStatus> | null>(null);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState<Platform | null>(null);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getApi<{ platforms: Record<Platform, PlatformStatus> }>('/api/social/status');
      setStatus(result.platforms);
      const available = Object.values(result.platforms).some(item => item.configured);
      const anyConnected = Object.values(result.platforms).some(item => item.connected);
      const wasDismissed = window.sessionStorage.getItem(DISMISSED_KEY) === '1';
      setDismissed(wasDismissed);
      if (available && !anyConnected && !wasDismissed) setOpen(true);
      // Pull fresh numbers for any newly approved posts (connected accounts,
      // or public Instagram likes / comments); show them by reloading once
      // per session if anything changed.
      const refreshed = await postApi<{ results?: { postsUpdated: number }[]; publicInstagram?: { postsUpdated: number } | null }>('/api/social/refresh', {}).catch(() => null);
      const updated = (refreshed?.results ?? []).some(item => item.postsUpdated > 0) || (refreshed?.publicInstagram?.postsUpdated ?? 0) > 0;
      if (updated && window.sessionStorage.getItem(RELOADED_KEY) !== '1') {
        window.sessionStorage.setItem(RELOADED_KEY, '1');
        window.location.reload();
      }
    } catch (loadError) {
      console.error('SOCIAL STATUS LOAD FAILED', loadError);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Coming back from Instagram / TikTok (?social=…).
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('social');
    if (!value) return;
    const texts: Record<string, { tone: 'error' | 'success'; text: string }> = {
      connected: { tone: 'success', text: t.socialOutcomeConnected },
      cancelled: { tone: 'error', text: t.socialOutcomeCancelled },
      expired: { tone: 'error', text: t.socialOutcomeExpired },
      no_instagram_page: { tone: 'error', text: t.socialOutcomeNoInstagramPage },
      unavailable: { tone: 'error', text: t.socialOutcomeUnavailable },
      error: { tone: 'error', text: t.socialOutcomeError },
    };
    setOutcome(texts[value] ?? texts.error);
    const url = new URL(window.location.href);
    url.searchParams.delete('social');
    window.history.replaceState(window.history.state, '', url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (platform: Platform) => {
    setError('');
    setBusy(platform);
    try {
      const { url } = await postApi<{ url: string }>('/api/social/connect', { platform, returnTo: 'approved-content' });
      window.location.href = url;
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : t.socialOutcomeError);
      setBusy(null);
    }
  };

  const notNow = () => {
    window.sessionStorage.setItem(DISMISSED_KEY, '1');
    setDismissed(true);
    setOpen(false);
  };

  const available = status ? (Object.keys(status) as Platform[]).filter(platform => status[platform].configured) : [];
  const anyConnected = status ? Object.values(status).some(item => item.connected) : false;
  const showWarning = Boolean(status) && available.length > 0 && !anyConnected && dismissed && !open;

  return (
    <>
      {outcome && (
        <p className={cn(
          'mb-4 rounded-lg border px-3 py-2 text-sm font-medium',
          outcome.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-primary/20 bg-primary/10 text-primary',
        )}>
          {outcome.text}
        </p>
      )}

      {showWarning && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700" />
            <p className="text-sm font-medium text-amber-900">{t.connectWarning}</p>
          </div>
          <Button size="sm" className="shrink-0 bg-primary text-white" onClick={() => setOpen(true)}>
            {t.connectWarningAction}
          </Button>
        </div>
      )}

      <Dialog open={open} onOpenChange={value => { if (!value) notNow(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.connectPromptTitle}</DialogTitle>
            <DialogDescription>{t.connectPromptBody}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            {available.includes('tiktok') && (
              <Button className="h-11 justify-start gap-3 bg-black text-white hover:bg-black/85" disabled={busy !== null} onClick={() => void connect('tiktok')}>
                <Music2 className="size-4" />
                {busy === 'tiktok' ? t.socialRefreshing : t.socialConnect('TikTok')}
              </Button>
            )}
            {available.includes('instagram') && (
              <Button className="h-11 justify-start gap-3 bg-primary text-white" disabled={busy !== null} onClick={() => void connect('instagram')}>
                <Instagram className="size-4" />
                {busy === 'instagram' ? t.socialRefreshing : t.socialConnect('Instagram')}
              </Button>
            )}
            {available.includes('instagram') && (
              <p className="text-xs text-muted-foreground">{t.connectPromptInstagramNote}</p>
            )}
            {error && <p className="text-xs font-medium text-red-700">{error}</p>}
          </div>

          <DialogFooter>
            <Button variant="ghost" className="text-muted-foreground" disabled={busy !== null} onClick={notNow}>
              {t.promptDismiss}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
