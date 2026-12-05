import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pushLineMessage } from './line';

// Server-only. Reaches a creator through every channel they have set up:
// LINE (if they linked their account) and browser push (if they allowed it).
// Each channel is best-effort — a failure is reported, never thrown.

type PushSubscriptionRow = { endpoint: string; p256dh: string | null; auth: string | null };

export type CreatorNotification = {
  title: string;
  body: string;
  /** Path inside the app the notification opens, e.g. '/notifications'. */
  url: string;
};

export type NotifyResult = { line: 'sent' | 'not_linked' | 'not_configured' | 'failed'; push: number; pushSubscriptions: number };

function normalizeEnvValue(value: string | undefined, key: string) {
  if (!value) return '';
  return value
    .trim()
    .replace(new RegExp(`^${key}\\s*=\\s*`), '')
    .replace(/^["']|["']$/g, '')
    .replace(/\s/g, '');
}

const vapidPublicKey = normalizeEnvValue(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, 'NEXT_PUBLIC_VAPID_PUBLIC_KEY');
const vapidPrivateKey = normalizeEnvValue(process.env.VAPID_PRIVATE_KEY, 'VAPID_PRIVATE_KEY');
const vapidSubject = process.env.VAPID_SUBJECT ?? 'mailto:notifications@rollerkluster.com';

export async function notifyCreator(
  adminClient: SupabaseClient,
  creatorId: string,
  notification: CreatorNotification,
): Promise<NotifyResult> {
  const result: NotifyResult = { line: 'not_linked', push: 0, pushSubscriptions: 0 };

  const [{ data: profile }, { data: subscriptions }] = await Promise.all([
    adminClient.from('creator_profiles').select('line_user_id').eq('user_id', creatorId).maybeSingle(),
    adminClient.from('push_subscriptions').select('endpoint, p256dh, auth').eq('creator_id', creatorId),
  ]);

  const lineUserId = typeof profile?.line_user_id === 'string' ? profile.line_user_id : '';
  const linePromise = lineUserId
    ? pushLineMessage(lineUserId, `${notification.title}\n${notification.body}`)
        .then(outcome => {
          result.line = outcome.skipped ? 'not_configured' : outcome.error ? 'failed' : 'sent';
        })
        .catch(() => {
          result.line = 'failed';
        })
    : Promise.resolve();

  const usable = ((subscriptions ?? []) as PushSubscriptionRow[]).filter(sub => sub.endpoint && sub.p256dh && sub.auth);
  result.pushSubscriptions = usable.length;
  let pushPromise: Promise<unknown> = Promise.resolve();
  if (usable.length > 0 && vapidPublicKey && vapidPrivateKey) {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    const payload = JSON.stringify(notification);
    pushPromise = Promise.allSettled(
      usable.map(sub => webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh as string, auth: sub.auth as string } },
        payload,
      )),
    ).then(outcomes => {
      result.push = outcomes.filter(outcome => outcome.status === 'fulfilled').length;
    });
  }

  await Promise.all([linePromise, pushPromise]);
  return result;
}
