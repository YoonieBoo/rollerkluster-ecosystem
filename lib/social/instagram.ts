import { instagramConfig, redirectUri } from './config';

// Server-only. Instagram API with Instagram Login (works for Instagram
// Business and Creator accounts; personal accounts cannot connect).
// Docs: developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login

export const INSTAGRAM_SCOPES = ['instagram_business_basic', 'instagram_business_manage_insights'];

const graph = (path: string) => `https://graph.instagram.com/${instagramConfig.graphVersion}${path}`;

async function readJson(response: Response) {
  const json = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || json.error) {
    const error = json.error as { message?: string } | string | undefined;
    const message = typeof error === 'string' ? error : error?.message ?? (json.error_message as string | undefined);
    throw new Error(`Instagram: ${message ?? `request failed (${response.status})`}`);
  }
  return json;
}

export function instagramAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_id: instagramConfig.appId,
    redirect_uri: redirectUri('instagram'),
    response_type: 'code',
    scope: INSTAGRAM_SCOPES.join(','),
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

export type InstagramToken = { accessToken: string; expiresAt: Date; userId: string; scopes: string };

/** Code → short-lived token → long-lived (60 day) token. */
export async function instagramExchangeCode(rawCode: string): Promise<InstagramToken> {
  const code = rawCode.replace(/#_$/, '');
  const shortLived = await readJson(await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: instagramConfig.appId,
      client_secret: instagramConfig.appSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri('instagram'),
      code,
    }),
  }));
  // The response is either flat or wrapped in data[0], depending on API version.
  const first = (Array.isArray(shortLived.data) ? shortLived.data[0] : shortLived) as Record<string, unknown>;
  const shortToken = String(first.access_token ?? '');
  if (!shortToken) throw new Error('Instagram: no access token returned.');

  const longLived = await readJson(await fetch(`https://graph.instagram.com/access_token?${new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: instagramConfig.appSecret,
    access_token: shortToken,
  }).toString()}`));

  const permissions = first.permissions;
  return {
    accessToken: String(longLived.access_token),
    expiresAt: new Date(Date.now() + Number(longLived.expires_in ?? 60 * 24 * 3600) * 1000),
    userId: String(first.user_id ?? ''),
    scopes: Array.isArray(permissions) ? permissions.join(',') : String(permissions ?? INSTAGRAM_SCOPES.join(',')),
  };
}

/** Long-lived tokens can be refreshed once they are 24h old and not expired. */
export async function instagramRefreshToken(accessToken: string) {
  const json = await readJson(await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({
    grant_type: 'ig_refresh_token',
    access_token: accessToken,
  }).toString()}`));
  return {
    accessToken: String(json.access_token),
    expiresAt: new Date(Date.now() + Number(json.expires_in ?? 60 * 24 * 3600) * 1000),
  };
}

export async function instagramProfile(accessToken: string) {
  const json = await readJson(await fetch(graph(`/me?${new URLSearchParams({
    fields: 'user_id,username,followers_count,media_count',
    access_token: accessToken,
  }).toString()}`)));
  return {
    id: String(json.user_id ?? json.id ?? ''),
    username: typeof json.username === 'string' ? json.username : null,
    followers: typeof json.followers_count === 'number' ? json.followers_count : null,
  };
}

export type InstagramMedia = { id: string; permalink: string; shortcode: string | null };

/** The account's recent posts (newest first), up to maxItems. */
export async function instagramMedia(accessToken: string, maxItems = 200): Promise<InstagramMedia[]> {
  const items: InstagramMedia[] = [];
  let next: string | null = graph(`/me/media?${new URLSearchParams({
    fields: 'id,permalink,timestamp',
    limit: '50',
    access_token: accessToken,
  }).toString()}`);
  while (next && items.length < maxItems) {
    const json = await readJson(await fetch(next));
    for (const row of (json.data ?? []) as { id: string; permalink?: string }[]) {
      const permalink = row.permalink ?? '';
      items.push({ id: row.id, permalink, shortcode: instagramShortcode(permalink) });
    }
    const paging = json.paging as { next?: string } | undefined;
    next = paging?.next ?? null;
  }
  return items;
}

export type PostMetrics = {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

// Not every metric exists for every media type (e.g. shares on some older
// posts), and asking for an unsupported one fails the whole request — so try
// the full set first, then fall back to smaller sets.
const METRIC_SETS = [
  ['views', 'reach', 'likes', 'comments', 'shares', 'saved'],
  ['reach', 'likes', 'comments', 'shares', 'saved'],
  ['reach', 'likes', 'comments', 'saved'],
];

export async function instagramPostMetrics(accessToken: string, mediaId: string): Promise<PostMetrics> {
  let lastError: unknown = null;
  for (const metrics of METRIC_SETS) {
    try {
      const json = await readJson(await fetch(graph(`/${mediaId}/insights?${new URLSearchParams({
        metric: metrics.join(','),
        access_token: accessToken,
      }).toString()}`)));
      const value = (name: string) => {
        const row = ((json.data ?? []) as { name: string; values?: { value: number }[]; total_value?: { value: number } }[])
          .find(item => item.name === name);
        const raw = row?.total_value?.value ?? row?.values?.[0]?.value;
        return typeof raw === 'number' ? raw : null;
      };
      return {
        views: value('views'),
        reach: value('reach'),
        likes: value('likes'),
        comments: value('comments'),
        shares: value('shares'),
        saves: value('saved'),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Instagram: could not read post insights.');
}

/** instagram.com/p/{code}, /reel/{code}, /reels/{code}, /tv/{code} → code */
export function instagramShortcode(url: string | null | undefined) {
  const match = (url ?? '').match(/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return match ? match[1] : null;
}
