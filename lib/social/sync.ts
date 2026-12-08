import type { SupabaseClient } from '@supabase/supabase-js';
import type { SocialPlatform } from './config';
import { decryptToken, encryptToken } from './crypto';
import {
  instagramMedia,
  instagramPostMetrics,
  instagramProfile,
  instagramRefreshToken,
  instagramShortcode,
} from './instagram';
import { tiktokProfile, tiktokRefreshToken, tiktokVideoId, tiktokVideoMetrics } from './tiktok';

// Server-only. Pulls fresh numbers for one connected account:
//   * follower count → social_connections + the creator's profile
//   * per-post metrics → every submission of theirs on that platform
// Runs daily from /api/social/sync (Vercel cron), right after connecting,
// and when the creator presses "Refresh now".

export type ConnectionRow = {
  id: string;
  creator_id: string;
  platform: SocialPlatform;
  external_user_id: string;
  username: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  refresh_expires_at: string | null;
  connected_at: string;
};

export type SyncResult = { platform: SocialPlatform; followers: number | null; postsMatched: number; postsUpdated: number; error?: string };

type SubmissionRow = { id: string; content_url: string | null; submission_link: string | null };

const DAY = 24 * 60 * 60 * 1000;
const platformLabel: Record<SocialPlatform, string> = { instagram: 'Instagram', tiktok: 'TikTok' };
const urlMatchesPlatform: Record<SocialPlatform, RegExp> = { instagram: /instagram\.com/i, tiktok: /tiktok\.com/i };

async function freshAccessToken(admin: SupabaseClient, row: ConnectionRow): Promise<string> {
  const accessToken = decryptToken(row.access_token_enc);
  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;

  if (row.platform === 'instagram') {
    // Refresh in the last 10 days of the 60-day life (needs to be ≥ 24h old).
    const connectedLongEnough = Date.now() - new Date(row.connected_at).getTime() > DAY;
    if (expiresAt && expiresAt - Date.now() < 10 * DAY && connectedLongEnough) {
      const refreshed = await instagramRefreshToken(accessToken);
      await admin.from('social_connections').update({
        access_token_enc: encryptToken(refreshed.accessToken),
        token_expires_at: refreshed.expiresAt.toISOString(),
      }).eq('id', row.id);
      return refreshed.accessToken;
    }
    return accessToken;
  }

  // TikTok access tokens last 24h.
  if (!expiresAt || expiresAt - Date.now() < 10 * 60 * 1000) {
    if (!row.refresh_token_enc) throw new Error('TikTok session expired. Please reconnect.');
    const refreshed = await tiktokRefreshToken(decryptToken(row.refresh_token_enc));
    await admin.from('social_connections').update({
      access_token_enc: encryptToken(refreshed.accessToken),
      token_expires_at: refreshed.expiresAt.toISOString(),
      refresh_token_enc: encryptToken(refreshed.refreshToken),
      refresh_expires_at: refreshed.refreshExpiresAt.toISOString(),
    }).eq('id', row.id);
    return refreshed.accessToken;
  }
  return accessToken;
}

async function updateProfileFollowers(admin: SupabaseClient, creatorId: string, platform: SocialPlatform, followers: number) {
  const { data: profile } = await admin
    .from('creator_profiles')
    .select('platform, additional_platforms')
    .eq('user_id', creatorId)
    .maybeSingle();
  if (!profile) return;
  const label = platformLabel[platform].toLowerCase();
  const update: Record<string, unknown> = {};
  if (typeof profile.platform === 'string' && profile.platform.toLowerCase() === label) {
    update.follower_count = followers;
    update.detected_follower_count = followers;
  }
  if (Array.isArray(profile.additional_platforms)) {
    let changed = false;
    const extras = (profile.additional_platforms as Record<string, unknown>[]).map(extra => {
      if (typeof extra.platform === 'string' && extra.platform.toLowerCase() === label && extra.followers !== followers) {
        changed = true;
        return { ...extra, followers };
      }
      return extra;
    });
    if (changed) update.additional_platforms = extras;
  }
  if (Object.keys(update).length > 0) {
    await admin.from('creator_profiles').update(update).eq('user_id', creatorId);
  }
}

function metricsUpdate(platform: SocialPlatform, mediaId: string, m: {
  views: number | null; reach?: number | null; likes: number | null; comments: number | null; shares: number | null; saves?: number | null;
}) {
  const views = m.views ?? m.reach ?? null;
  // "Impressions" on the dashboards: Instagram's reach (accounts that saw
  // it); TikTok only reports views.
  const impressions = platform === 'instagram' ? m.reach ?? m.views ?? null : m.views;
  const interactions = (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0);
  const base = views ?? impressions ?? 0;
  return {
    views,
    impressions,
    likes: m.likes,
    comments: m.comments,
    shares: m.shares,
    saves: m.saves ?? null,
    engagement_rate: base > 0 ? Math.round((interactions / base) * 10000) / 100 : null,
    external_media_id: mediaId,
    metrics_source: platform,
    metrics_synced_at: new Date().toISOString(),
  };
}

export async function syncConnection(admin: SupabaseClient, row: ConnectionRow): Promise<SyncResult> {
  const result: SyncResult = { platform: row.platform, followers: null, postsMatched: 0, postsUpdated: 0 };
  try {
    const accessToken = await freshAccessToken(admin, row);

    const profile = row.platform === 'instagram' ? await instagramProfile(accessToken) : await tiktokProfile(accessToken);
    result.followers = profile.followers;
    if (profile.followers !== null) await updateProfileFollowers(admin, row.creator_id, row.platform, profile.followers);

    const { data: submissionRows } = await admin
      .from('submissions')
      .select('id, content_url, submission_link')
      .eq('creator_ref', row.creator_id);
    const submissions = ((submissionRows ?? []) as SubmissionRow[])
      .map(item => ({ id: item.id, url: item.content_url || item.submission_link || '' }))
      .filter(item => urlMatchesPlatform[row.platform].test(item.url));

    if (submissions.length > 0 && row.platform === 'instagram') {
      const media = await instagramMedia(accessToken);
      const byShortcode = new Map(media.filter(item => item.shortcode).map(item => [item.shortcode as string, item.id]));
      for (const submission of submissions) {
        const shortcode = instagramShortcode(submission.url);
        const mediaId = shortcode ? byShortcode.get(shortcode) : undefined;
        if (!mediaId) continue; // not a post on this connected account
        result.postsMatched += 1;
        try {
          const metrics = await instagramPostMetrics(accessToken, mediaId);
          const { error } = await admin.from('submissions').update(metricsUpdate('instagram', mediaId, metrics)).eq('id', submission.id);
          if (!error) result.postsUpdated += 1;
        } catch (error) {
          console.error('INSTAGRAM POST METRICS FAILED', submission.id, error);
        }
      }
    }

    if (submissions.length > 0 && row.platform === 'tiktok') {
      const withIds = (await Promise.all(submissions.map(async item => ({ ...item, videoId: await tiktokVideoId(item.url) }))))
        .filter((item): item is { id: string; url: string; videoId: string } => Boolean(item.videoId));
      // video/query only returns the connected account's own videos.
      const metrics = await tiktokVideoMetrics(accessToken, [...new Set(withIds.map(item => item.videoId))]);
      const byId = new Map(metrics.map(item => [item.id, item]));
      for (const submission of withIds) {
        const video = byId.get(submission.videoId);
        if (!video) continue;
        result.postsMatched += 1;
        const { error } = await admin.from('submissions').update(metricsUpdate('tiktok', video.id, { ...video, saves: null })).eq('id', submission.id);
        if (!error) result.postsUpdated += 1;
      }
    }

    await admin.from('social_connections').update({
      username: profile.username ?? row.username,
      follower_count: profile.followers,
      last_synced_at: new Date().toISOString(),
      last_error: null,
    }).eq('id', row.id);
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    await admin.from('social_connections').update({ last_error: result.error.slice(0, 500) }).eq('id', row.id);
  }
  return result;
}

export const CONNECTION_COLUMNS =
  'id, creator_id, platform, external_user_id, username, access_token_enc, refresh_token_enc, token_expires_at, refresh_expires_at, connected_at';
