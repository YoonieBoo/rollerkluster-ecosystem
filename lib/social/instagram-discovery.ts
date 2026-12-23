import type { SupabaseClient } from '@supabase/supabase-js';
import { metaConfig } from './config';
import { instagramShortcode } from './instagram';
import { engagementRate } from '@/lib/submission-metrics';

// Server-only. Instagram "Business Discovery": our own RollerKluster Instagram
// looks up a creator's PUBLIC numbers by @username — followers, and likes /
// comments on their posts. The creator connects nothing. Views and reach are
// not public, so they still come from the creator (typed in, or read from an
// Insights screenshot). Works only for Creator / Business Instagram accounts.
//
// Settings (Vercel → Environment Variables):
//   INSTAGRAM_DISCOVERY_TOKEN       a Page access token of the Facebook Page linked
//                                   to RollerKluster's own Instagram (does not expire)
//   INSTAGRAM_DISCOVERY_ACCOUNT_ID  that Instagram's id (instagram_business_account.id)
// Docs: developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery

const env = (key: string) => (process.env[key] ?? '').trim();
const discoveryToken = () => env('INSTAGRAM_DISCOVERY_TOKEN');
const discoveryAccountId = () => env('INSTAGRAM_DISCOVERY_ACCOUNT_ID');

export const isDiscoveryConfigured = () => Boolean(discoveryToken() && discoveryAccountId());

/** Set on submissions whose likes / comments come from the public lookup. Not
 *  in AUTO_SOURCES: the creator can still add views / shares / saves. */
export const PUBLIC_SOURCE = 'instagram_public';

/** "@name", "name" or an instagram.com profile link → "name". */
export function instagramUsername(handle?: string | null, url?: string | null): string | null {
  const fromUrl = (url ?? '').match(/instagram\.com\/([A-Za-z0-9_.]{1,30})(?:[/?#]|$)/i)?.[1];
  const reserved = ['p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts'];
  const candidates = [fromUrl && !reserved.includes(fromUrl.toLowerCase()) ? fromUrl : null, (handle ?? '').trim().replace(/^@/, '')];
  for (const candidate of candidates) {
    if (candidate && /^[A-Za-z0-9_.]{1,30}$/.test(candidate)) return candidate.toLowerCase();
  }
  return null;
}

export class DiscoveryError extends Error {
  /** 'not_found' = no such account, or it is a personal (non-professional) account. */
  constructor(message: string, public kind: 'not_found' | 'api' = 'api') {
    super(message);
  }
}

type PublicMedia = { id: string; permalink: string | null; likes: number | null; comments: number | null };
export type PublicProfile = { username: string; followers: number | null; media: PublicMedia[] };

/**
 * Public profile + recent posts. Pages through the posts until every wanted
 * shortcode is found or `maxPages` × 50 posts have been read.
 */
export async function lookupInstagram(username: string, wantedShortcodes: string[] = [], maxPages = 4): Promise<PublicProfile> {
  if (!isDiscoveryConfigured()) throw new DiscoveryError('Instagram lookup is not set up.');
  const wanted = new Set(wantedShortcodes);
  const media: PublicMedia[] = [];
  let followers: number | null = null;
  let after: string | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const mediaPart = `media${after ? `.after(${after})` : ''}.limit(50){id,permalink,like_count,comments_count}`;
    const fields = `business_discovery.username(${username}){username,followers_count,${mediaPart}}`;
    const response = await fetch(`https://graph.facebook.com/${metaConfig.graphVersion}/${discoveryAccountId()}?${new URLSearchParams({
      fields,
      access_token: discoveryToken(),
    }).toString()}`);
    const json = await response.json().catch(() => ({})) as {
      business_discovery?: {
        followers_count?: number;
        media?: { data?: { id: string; permalink?: string; like_count?: number; comments_count?: number }[]; paging?: { cursors?: { after?: string } } };
      };
      error?: { message?: string; code?: number; error_subcode?: number };
    };
    if (!response.ok || json.error) {
      // 110 / 2207013: no such user, or not a Creator / Business account.
      const notFound = json.error?.code === 110 || json.error?.error_subcode === 2207013;
      throw new DiscoveryError(`Instagram lookup: ${json.error?.message ?? `request failed (${response.status})`}`, notFound ? 'not_found' : 'api');
    }
    const found = json.business_discovery;
    if (!found) throw new DiscoveryError('Instagram lookup: account not found.', 'not_found');
    if (page === 0) followers = typeof found.followers_count === 'number' ? found.followers_count : null;

    for (const item of found.media?.data ?? []) {
      media.push({
        id: String(item.id),
        permalink: item.permalink ?? null,
        // like_count is missing when the creator hides like counts.
        likes: typeof item.like_count === 'number' ? item.like_count : null,
        comments: typeof item.comments_count === 'number' ? item.comments_count : null,
      });
      const code = instagramShortcode(item.permalink);
      if (code) wanted.delete(code);
    }
    after = found.media?.paging?.cursors?.after ?? null;
    if (wanted.size === 0 || !after) break;
  }
  return { username, followers, media };
}

type Submission = {
  id: string;
  content_url: string | null;
  submission_link: string | null;
  views: number | null;
  shares: number | null;
  saves: number | null;
  metrics_source: string | null;
};

export type PublicSyncResult = { username: string | null; followers: number | null; postsUpdated: number; error?: string };

/**
 * For a creator WITHOUT a connected Instagram: refresh followers and the
 * likes / comments of their Instagram submissions from public data.
 * Views, shares and saves (typed in / from a screenshot) are left alone.
 */
export async function syncInstagramPublic(
  admin: SupabaseClient,
  creatorId: string,
  updateFollowers: (followers: number) => Promise<void>,
): Promise<PublicSyncResult> {
  const result: PublicSyncResult = { username: null, followers: null, postsUpdated: 0 };
  if (!isDiscoveryConfigured()) return { ...result, error: 'not configured' };

  const { data: profile } = await admin
    .from('creator_profiles')
    .select('platform, social_handle, social_profile_url, additional_platforms')
    .eq('user_id', creatorId)
    .maybeSingle();
  if (!profile) return result;
  const extras = Array.isArray(profile.additional_platforms) ? profile.additional_platforms as Record<string, unknown>[] : [];
  const instagramExtra = extras.find(item => String(item.platform ?? '').toLowerCase() === 'instagram');
  const username = String(profile.platform ?? '').toLowerCase() === 'instagram'
    ? instagramUsername(profile.social_handle, profile.social_profile_url)
    : instagramExtra ? instagramUsername(String(instagramExtra.handle ?? ''), String(instagramExtra.url ?? '')) : null;
  result.username = username;
  if (!username) return result;

  const { data: rows } = await admin
    .from('submissions')
    .select('id, content_url, submission_link, views, shares, saves, metrics_source')
    .eq('creator_ref', creatorId);
  const submissions = ((rows ?? []) as Submission[])
    .map(item => ({ ...item, code: instagramShortcode(item.content_url || item.submission_link) }))
    .filter((item): item is Submission & { code: string } => Boolean(item.code));

  try {
    const found = await lookupInstagram(username, submissions.map(item => item.code));
    result.followers = found.followers;
    if (found.followers !== null) await updateFollowers(found.followers);

    const byCode = new Map(found.media.map(item => [instagramShortcode(item.permalink), item]));
    for (const submission of submissions) {
      const post = byCode.get(submission.code);
      if (!post) continue; // not on this account, or older than the posts we read
      const merged = { views: submission.views, likes: post.likes, comments: post.comments, shares: submission.shares, saves: submission.saves };
      const { error } = await admin.from('submissions').update({
        likes: post.likes,
        comments: post.comments,
        engagement_rate: engagementRate(merged),
        external_media_id: post.id,
        // Keep "self-reported" / "reviewer" when someone has typed numbers in.
        ...(submission.metrics_source ? {} : { metrics_source: PUBLIC_SOURCE }),
        metrics_synced_at: new Date().toISOString(),
      }).eq('id', submission.id);
      if (!error) result.postsUpdated += 1;
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  return result;
}
