'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase-client';
import { useUiStore } from '@/lib/ui-store';
import { useL, useT } from '@/lib/language-context';

const vapidPublicKey = normalizeVapidPublicKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);

type PushStatus = 'checking' | 'ready' | 'saving' | 'enabled' | 'blocked' | 'unsupported' | 'missing_config' | 'error';
type BrowserContext = {
  isIosSafari: boolean;
  isStandalone: boolean;
};

export function PushSubscriptionManager() {
  const t = useT();
  const { activeRole, authHydrated, isAuthenticated, sessionUser, creatorProfile } = useUiStore();
  const L = useL();
  // "Not now" hides the prompt for this browser session.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    setDismissed(window.sessionStorage.getItem('rk-push-prompt-dismissed') === '1');
  }, []);
  const dismiss = () => {
    window.sessionStorage.setItem('rk-push-prompt-dismissed', '1');
    setDismissed(true);
  };
  const [status, setStatus] = useState<PushStatus>('checking');
  const [errorMessage, setErrorMessage] = useState('');
  const [browserContext, setBrowserContext] = useState<BrowserContext>({ isIosSafari: false, isStandalone: false });
  const savedUserRef = useRef<string | null>(null);
  const isCreatorSession = authHydrated && isAuthenticated && activeRole === 'creator' && Boolean(sessionUser?.id);

  const saveExistingSubscription = useCallback(async () => {
    if (!isCreatorSession || !sessionUser?.id || !supabase || !vapidPublicKey) return;
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (savedUserRef.current === sessionUser.id) return;

    savedUserRef.current = sessionUser.id;
    try {
      await saveCreatorPushSubscription(sessionUser.id, vapidPublicKey);
      setStatus('enabled');
    } catch (error) {
      console.error('Failed to save push subscription', error);
      savedUserRef.current = null;
      setErrorMessage(error instanceof Error ? error.message : 'Could not save notification subscription.');
      setStatus('error');
    }
  }, [isCreatorSession, sessionUser?.id]);

  useEffect(() => {
    if (!isCreatorSession) {
      setStatus('checking');
      return;
    }
    if (!supabase || !vapidPublicKey) {
      setStatus('missing_config');
      return;
    }
    const context = getBrowserContext();
    setBrowserContext(context);
    if (context.isIosSafari && !context.isStandalone) {
      setStatus('unsupported');
      return;
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setStatus('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setStatus('blocked');
      return;
    }
    if (Notification.permission === 'granted') {
      setStatus('enabled');
      void saveExistingSubscription();
      return;
    }
    setStatus('ready');
  }, [isCreatorSession, saveExistingSubscription]);

  const enableNotifications = async () => {
    if (!isCreatorSession || !sessionUser?.id || !supabase || !vapidPublicKey) return;
    setErrorMessage('');
    setStatus('saving');

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') {
        setStatus('blocked');
        return;
      }
      if (permission !== 'granted') {
        setStatus('ready');
        return;
      }

      await saveCreatorPushSubscription(sessionUser.id, vapidPublicKey);
      savedUserRef.current = sessionUser.id;
      setStatus('enabled');
    } catch (error) {
      console.error('Failed to enable push notifications', error);
      setErrorMessage(error instanceof Error ? error.message : 'Could not enable notifications.');
      setStatus('error');
    }
  };

  // Never during onboarding: it covered the form's Continue button.
  if (!isCreatorSession || !creatorProfile?.onboardingCompleted || dismissed || status === 'checking' || status === 'enabled') return null;

  const isIosSafariBrowser = status === 'unsupported' && browserContext.isIosSafari && !browserContext.isStandalone;

  return (
    <div className="fixed bottom-[88px] right-4 z-[70] w-[min(360px,calc(100vw-2rem))] rounded-[12px] border border-border bg-white p-4 shadow-xl md:bottom-4">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
          <Bell className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">{t.pushTitle}</p>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            {status === 'blocked'
              ? t.pushBlocked
              : status === 'unsupported'
                ? isIosSafariBrowser ? t.pushIosHint : t.pushUnsupported
                : status === 'missing_config'
                  ? t.pushMissingConfig
                  : t.pushPrompt}
          </p>
          {errorMessage && <p className="mt-2 text-xs font-semibold text-red-700">{errorMessage}</p>}
          <div className="mt-3 flex items-center gap-2">
            {(status === 'ready' || status === 'error' || status === 'saving') && (
              <Button
                type="button"
                className="h-9 bg-primary text-white"
                disabled={status === 'saving'}
                onClick={() => void enableNotifications()}
              >
                {status === 'saving' ? t.pushEnabling : t.pushEnable}
              </Button>
            )}
            <Button type="button" variant="ghost" className="h-9 text-muted-foreground" disabled={status === 'saving'} onClick={dismiss}>
              {L('ไว้ทีหลัง', 'Not now')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function getBrowserContext(): BrowserContext {
  if (typeof window === 'undefined') return { isIosSafari: false, isStandalone: false };

  const userAgent = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(userAgent) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isSafari = /^((?!CriOS|FxiOS|EdgiOS|OPiOS).)*Safari/i.test(userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || ('standalone' in window.navigator && window.navigator.standalone === true);

  return {
    isIosSafari: isIos && isSafari,
    isStandalone,
  };
}

async function saveCreatorPushSubscription(currentUserId: string, publicKey: string) {
  if (!supabase) throw new Error('Supabase is not configured.');

  await navigator.serviceWorker.register('/sw.js');
  // A freshly registered worker is still installing; subscribing before it
  // is active fails with "no active Service Worker". Wait until it is ready.
  const reg = await navigator.serviceWorker.ready;
  const existingSub = await reg.pushManager.getSubscription();
  const sub = existingSub ?? await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToArrayBuffer(publicKey),
  });
  const json = sub.toJSON();
  if (!json.endpoint) throw new Error('Browser did not return a push endpoint.');

  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !data.session?.access_token) {
    throw new Error(sessionError?.message ?? 'You must be signed in to enable notifications.');
  }

  const response = await fetch('/api/push-subscriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      creator_id: currentUserId,
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
    }),
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => undefined) as { error?: string } | undefined;
    throw new Error(detail?.error ?? 'Could not save notification subscription.');
  }
}

function normalizeVapidPublicKey(value?: string) {
  if (!value) return '';

  return value
    .trim()
    .replace(/^NEXT_PUBLIC_VAPID_PUBLIC_KEY\s*=\s*/, '')
    .replace(/^["']|["']$/g, '')
    .replace(/\s/g, '');
}

function urlBase64ToArrayBuffer(value: string) {
  const normalizedValue = normalizeVapidPublicKey(value);
  const padding = '='.repeat((4 - normalizedValue.length % 4) % 4);
  const base64 = `${normalizedValue}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let index = 0; index < rawData.length; index += 1) {
    outputArray[index] = rawData.charCodeAt(index);
  }

  if (outputArray.length !== 65 || outputArray[0] !== 4) {
    throw new Error('The VAPID public key is invalid. Check NEXT_PUBLIC_VAPID_PUBLIC_KEY in Vercel and redeploy.');
  }

  return outputArray.buffer.slice(outputArray.byteOffset, outputArray.byteOffset + outputArray.byteLength);
}
