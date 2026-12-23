import { redirectUri, tiktokConfig } from './config';

// Server-only. TikTok Login Kit + Display API (v2).
// Docs: developers.tiktok.com/doc/login-kit-web , /doc/display-api-overview

export const TIKTOK_SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'];

async function readJson(response: Response) {
  const json = await response.json().catch(() => ({})) as Record<string, unknown>;
  const error = json.error as { code?: string; message?: string } | string | undefined;
  const hasError = typeof error === 'string' ? Boolean(error) : Boolean(error?.code && error.code !== 'ok');
  if (!response.ok || hasError) {
    const message = typeof error === 'string'
      ? `${error}${json.error_description ? `: ${json.error_description}` : ''}`
      : [error?.message, error?.code && `(${error.code})`].filter(Boolean).join(' ');
    throw new Error(`TikTok: ${message || `request failed (${response.status})`}`);
  }
  return json;
}

export function tiktokAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_key: tiktokConfig.clientKey,
    scope: TIKTOK_SCOPES.join(','),
    response_type: 'code',
    redirect_uri: redirectUri('tiktok'),
    state,
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
}

export type TiktokToken = {
  accessToken: string;
  expiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
  openId: string;
  scopes: string;
};

function toToken(json: Record<string, unknown>): TiktokToken {
  return {
    accessToken: String(json.access_token ?? ''),
    expiresAt: new Date(Date.now() + Number(json.expires_in ?? 86400) * 1000),
    refreshToken: String(json.refresh_token ?? ''),
    refreshExpiresAt: new Date(Date.now() + Number(json.refresh_expires_in ?? 365 * 86400) * 1000),
    openId: String(json.open_id ?? ''),
    scopes: String(json.scope ?? TIKTOK_SCOPES.join(',')),
  };
}

const tokenEndpoint = 'https://open.tiktokapis.com/v2/oauth/token/';
const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };

export async function tiktokExchangeCode(code: string) {
  return toToken(await readJson(await fetch(tokenEndpoint, {
    method: 'POST',
    headers: formHeaders,
    body: new URLSearchParams({
      client_key: tiktokConfig.clientKey,
      client_secret: tiktokConfig.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri('tiktok'),
    }),
  })));
}

/** Access tokens last 24h; the refresh token (1 year) gets a new one. */
export async function tiktokRefreshToken(refreshToken: string) {
  return toToken(await readJson(await fetch(tokenEndpoint, {
    method: 'POST',
    headers: formHeaders,
    body: new URLSearchParams({
      client_key: tiktokConfig.clientKey,
      client_secret: tiktokConfig.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  })));
}

export async function tiktokProfile(accessToken: string) {
  // A creator can untick optional permissions on TikTok's consent screen, and
  // asking for a field whose permission was not granted fails the whole call
  // — so fall back to fewer fields instead of failing the connection.
  const fieldSets = [
    'open_id,username,display_name,follower_count',
    'open_id,display_name,follower_count',
    'open_id,display_name',
  ];
  let json: Record<string, unknown> | null = null;
  let lastError: unknown = null;
  for (const fields of fieldSets) {
    try {
      json = await readJson(await fetch(`https://open.tiktokapis.com/v2/user/info/?fields=${fields}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }));
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!json) throw lastError instanceof Error ? lastError : new Error('TikTok: could not read the profile.');
  const user = ((json.data as { user?: Record<string, unknown> } | undefined)?.user ?? {});
  return {
    id: String(user.open_id ?? ''),
    username: typeof user.username === 'string' ? user.username : typeof user.display_name === 'string' ? user.display_name : null,
    followers: typeof user.follower_count === 'number' ? user.follower_count : null,
  };
}

export type TiktokVideoMetrics = { id: string; views: number | null; likes: number | null; comments: number | null; shares: number | null };

/** Metrics for up to 20 of the creator's own videos per call. */
export async function tiktokVideoMetrics(accessToken: string, videoIds: string[]): Promise<TiktokVideoMetrics[]> {
  const results: TiktokVideoMetrics[] = [];
  for (let i = 0; i < videoIds.length; i += 20) {
    const json = await readJson(await fetch(
      'https://open.tiktokapis.com/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: { video_ids: videoIds.slice(i, i + 20) } }),
      },
    ));
    const videos = ((json.data as { videos?: Record<string, unknown>[] } | undefined)?.videos ?? []);
    for (const video of videos) {
      const num = (value: unknown) => (typeof value === 'number' ? value : null);
      results.push({
        id: String(video.id),
        views: num(video.view_count),
        likes: num(video.like_count),
        comments: num(video.comment_count),
        shares: num(video.share_count),
      });
    }
  }
  return results;
}

/** tiktok.com/@user/video/{id} → id. Short links (vm./vt.tiktok.com) are followed first. */
export async function tiktokVideoId(url: string | null | undefined): Promise<string | null> {
  // Short share links can expand to tiktok.com/@/video/<id> (empty username).
  const direct = (value: string) => value.match(/tiktok\.com\/(?:@[^/]*\/)?(?:video|photo)\/(\d+)/i)?.[1] ?? null;
  if (!url) return null;
  const found = direct(url);
  if (found) return found;
  if (!/^https?:\/\/(vm|vt|www)\.tiktok\.com\//i.test(url)) return null;
  // Short share links redirect to the full video URL. Some TikTok edges refuse
  // HEAD, so fall back to GET.
  for (const method of ['HEAD', 'GET'] as const) {
    try {
      const response = await fetch(url, {
        method,
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RollerKluster/1.0)' },
      });
      const id = direct(response.url);
      if (id) return id;
    } catch {
      // try the next method
    }
  }
  return null;
}
