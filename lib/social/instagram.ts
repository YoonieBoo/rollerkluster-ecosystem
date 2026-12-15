import { metaConfig, redirectUri } from './config';

// Server-only. Instagram Graph API through Facebook Login ("API setup with
// Facebook login" in the Meta dashboard). New Meta apps can no longer use
// Instagram Login, and "Unified login" only covers a business's own accounts.
//
// The creator logs in with Facebook and picks the Facebook Page their
// Instagram Creator/Business account is linked to. We keep that Page's access
// token: Page tokens obtained from a long-lived user token do not expire, so
// creators don't have to reconnect every 60 days.
// Docs: developers.facebook.com/docs/instagram-platform/instagram-graph-api

export const INSTAGRAM_PERMISSIONS = [
  'instagram_basic',
  'instagram_manage_insights',
  'pages_show_list',
  'pages_read_engagement',
  'business_management',
];

const graph = (path: string) => `https://graph.facebook.com/${metaConfig.graphVersion}${path}`;

export class InstagramError extends Error {
  /** 'no_instagram_page' | 'token_invalid' | 'api' */
  constructor(message: string, public kind: 'no_instagram_page' | 'token_invalid' | 'api' = 'api') {
    super(message);
  }
}

async function readJson(response: Response) {
  const json = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || json.error) {
    const error = json.error as { message?: string; code?: number } | undefined;
    // 190 = expired / revoked token (e.g. the creator removed the app or changed their password).
    const kind = error?.code === 190 ? 'token_invalid' : 'api';
    throw new InstagramError(`Instagram: ${error?.message ?? `request failed (${response.status})`}`, kind);
  }
  return json;
}

export function instagramAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_id: metaConfig.appId,
    redirect_uri: redirectUri('instagram'),
    response_type: 'code',
    state,
  });
  // Facebook Login for Business apps use a saved configuration (config_id)
  // instead of a scope list; plain Facebook Login uses scope.
  if (metaConfig.configId) params.set('config_id', metaConfig.configId);
  else params.set('scope', INSTAGRAM_PERMISSIONS.join(','));
  return `https://www.facebook.com/${metaConfig.graphVersion}/dialog/oauth?${params.toString()}`;
}

export type InstagramConnection = {
  metaUserId: string;
  instagramId: string;
  username: string | null;
  followers: number | null;
  pageAccessToken: string;
  scopes: string;
};

/** Code → long-lived user token → the Page linked to an Instagram professional account. */
export async function instagramConnect(code: string): Promise<InstagramConnection> {
  const shortLived = await readJson(await fetch(graph(`/oauth/access_token?${new URLSearchParams({
    client_id: metaConfig.appId,
    client_secret: metaConfig.appSecret,
    redirect_uri: redirectUri('instagram'),
    code,
  }).toString()}`)));

  const longLived = await readJson(await fetch(graph(`/oauth/access_token?${new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: metaConfig.appId,
    client_secret: metaConfig.appSecret,
    fb_exchange_token: String(shortLived.access_token ?? ''),
  }).toString()}`)));
  const userToken = String(longLived.access_token ?? shortLived.access_token ?? '');
  if (!userToken) throw new InstagramError('Instagram: no access token returned.');

  const me = await readJson(await fetch(graph(`/me?${new URLSearchParams({ fields: 'id', access_token: userToken }).toString()}`)));

  const pages = await readJson(await fetch(graph(`/me/accounts?${new URLSearchParams({
    fields: 'id,name,access_token,instagram_business_account{id,username,followers_count}',
    limit: '100',
    access_token: userToken,
  }).toString()}`)));
  const page = ((pages.data ?? []) as {
    access_token?: string;
    instagram_business_account?: { id: string; username?: string; followers_count?: number };
  }[]).find(item => item.instagram_business_account?.id && item.access_token);
  if (!page?.instagram_business_account || !page.access_token) {
    throw new InstagramError(
      'No Instagram professional account linked to a Facebook Page was shared.',
      'no_instagram_page',
    );
  }

  const permissions = await fetch(graph(`/me/permissions?access_token=${encodeURIComponent(userToken)}`))
    .then(res => res.json() as Promise<{ data?: { permission: string; status: string }[] }>)
    .catch(() => ({ data: [] as { permission: string; status: string }[] }));

  return {
    metaUserId: String(me.id ?? ''),
    instagramId: page.instagram_business_account.id,
    username: page.instagram_business_account.username ?? null,
    followers: typeof page.instagram_business_account.followers_count === 'number' ? page.instagram_business_account.followers_count : null,
    pageAccessToken: page.access_token,
    scopes: (permissions.data ?? []).filter(item => item.status === 'granted').map(item => item.permission).join(','),
  };
}

export async function instagramProfile(accessToken: string, instagramId: string) {
  const json = await readJson(await fetch(graph(`/${instagramId}?${new URLSearchParams({
    fields: 'id,username,followers_count',
    access_token: accessToken,
  }).toString()}`)));
  return {
    id: String(json.id ?? instagramId),
    username: typeof json.username === 'string' ? json.username : null,
    followers: typeof json.followers_count === 'number' ? json.followers_count : null,
  };
}

export type InstagramMedia = { id: string; permalink: string; shortcode: string | null };

/** The account's recent posts (newest first), up to maxItems. */
export async function instagramMedia(accessToken: string, instagramId: string, maxItems = 200): Promise<InstagramMedia[]> {
  const items: InstagramMedia[] = [];
  let next: string | null = graph(`/${instagramId}/media?${new URLSearchParams({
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

// Not every metric exists for every media type, and asking for an
// unsupported one fails the whole request — so try the full set first, then
// fall back to smaller sets.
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
      if (error instanceof InstagramError && error.kind === 'token_invalid') throw error;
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

export type InstagramAudience = {
  cities: { name: string; share: number }[];
  ages: { name: string; share: number }[];
  genders: { name: string; share: number }[];
};

/**
 * Follower demographics (city, age, gender) as shares of the total. Instagram
 * only returns these for accounts with 100+ followers; returns null when
 * unavailable rather than failing.
 */
export async function instagramAudience(accessToken: string, instagramId: string): Promise<InstagramAudience | null> {
  const breakdown = async (dimension: 'city' | 'age' | 'gender') => {
    try {
      const json = await readJson(await fetch(graph(`/${instagramId}/insights?${new URLSearchParams({
        metric: 'follower_demographics',
        period: 'lifetime',
        metric_type: 'total_value',
        breakdown: dimension,
        access_token: accessToken,
      }).toString()}`)));
      const row = ((json.data ?? []) as { total_value?: { breakdowns?: { results?: { dimension_values?: string[]; value?: number }[] }[] } }[])[0];
      const results = row?.total_value?.breakdowns?.[0]?.results ?? [];
      const total = results.reduce((sum, item) => sum + (item.value ?? 0), 0);
      if (total <= 0) return [];
      return results
        .map(item => ({ name: item.dimension_values?.[0] ?? '', share: Math.round(((item.value ?? 0) / total) * 1000) / 10 }))
        .filter(item => item.name)
        .sort((a, b) => b.share - a.share)
        .slice(0, 6);
    } catch {
      return [];
    }
  };
  const [cities, ages, genders] = await Promise.all([breakdown('city'), breakdown('age'), breakdown('gender')]);
  if (cities.length === 0 && ages.length === 0 && genders.length === 0) return null;
  return { cities, ages, genders };
}

/** Cover image for one of the connected account's posts (video thumbnail, or the image itself). */
export async function instagramMediaCover(accessToken: string, mediaId: string): Promise<string | null> {
  try {
    const json = await readJson(await fetch(graph(`/${mediaId}?${new URLSearchParams({
      fields: 'media_type,media_url,thumbnail_url',
      access_token: accessToken,
    }).toString()}`), { signal: AbortSignal.timeout(5000) }));
    const thumbnail = typeof json.thumbnail_url === 'string' ? json.thumbnail_url : null;
    const media = typeof json.media_url === 'string' && json.media_type !== 'VIDEO' ? json.media_url : null;
    return thumbnail ?? media;
  } catch {
    return null;
  }
}
