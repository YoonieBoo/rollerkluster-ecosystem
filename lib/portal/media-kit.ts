import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { decryptToken } from '@/lib/social/crypto';
import { postMedia } from './post-media';

// Server-only. Public media kit data: only what a creator would show a brand
// (never email, phone, LINE or payout details).

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{2,39}$/;

export function slugFromHandle(handle: string | null | undefined, fallback: string) {
  const base = (handle ?? '').replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return SLUG_PATTERN.test(base) ? base : `creator-${fallback.slice(0, 8)}`;
}

export function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export type MediaKitPost = {
  id: string;
  brand: string;
  title: string;
  platform: string;
  url: string;
  views: number;
  likes: number;
  engagementRate: number | null;
  approvedAt: string | null;
  /** Real cover image (expires; fetched fresh). */
  cover: string | null;
  /** Official TikTok / Instagram player for playing it in the page. */
  embedUrl: string | null;
  /** Show the player right in the card (TikTok) instead of a cover. */
  inlinePlayer: boolean;
};

export type MediaKit = {
  creatorId: string;
  name: string;
  handle: string;
  bio: string;
  categories: string[];
  university: string | null;
  faculty: string | null;
  province: string | null;
  tier: string;
  platforms: { name: string; handle: string; followers: number }[];
  followers: number;
  engagementRate: number | null;
  avgViews: number;
  posts: MediaKitPost[];
  insight: {
    persona_title: string | null;
    persona_text: string | null;
    locations_title: string | null;
    locations_text: string | null;
    keywords: string[];
    strengths: string[];
    audience_source: string | null;
  } | null;
};

type ExtraPlatform = { platform?: string; handle?: string; followers?: number };

export async function loadMediaKit(db: SupabaseClient, creatorId: string): Promise<MediaKit | null> {
  const [{ data: profile }, { data: submissions }, { data: insight }, { data: connections }] = await Promise.all([
    db.from('creator_profiles')
      .select('user_id, creator_name, display_name, social_handle, bio, content_categories, university, faculty, province, creator_rank, platform, follower_count, engagement_rate, additional_platforms')
      .eq('user_id', creatorId)
      .maybeSingle(),
    db.from('submissions')
      .select('id, campaign_id, platform, content_url, submission_link, content_type, views, likes, engagement_rate, status, approved_at, external_media_id, metrics_source')
      .eq('creator_ref', creatorId)
      .eq('status', 'approved')
      .order('approved_at', { ascending: false })
      .limit(24),
    db.from('creator_ai_insights')
      .select('persona_title, persona_text, locations_title, locations_text, keywords, strengths, audience_source')
      .eq('creator_id', creatorId)
      .maybeSingle(),
    db.from('social_connections').select('platform, username, follower_count, access_token_enc').eq('creator_id', creatorId),
  ]);
  if (!profile) return null;

  const campaignIds = [...new Set((submissions ?? []).map(row => row.campaign_id as string))];
  const { data: campaigns } = campaignIds.length
    ? await db.from('campaigns').select('id, name, client_name').in('id', campaignIds)
    : { data: [] as { id: string; name: string; client_name: string }[] };
  const campaignById = new Map((campaigns ?? []).map(row => [row.id as string, row]));

  const platforms: MediaKit['platforms'] = [];
  const add = (name: string | null | undefined, handle: string | null | undefined, followers: number | null | undefined) => {
    if (!name) return;
    const key = name.toLowerCase();
    const existing = platforms.find(item => item.name.toLowerCase() === key);
    if (existing) {
      existing.followers = Math.max(existing.followers, followers ?? 0);
      return;
    }
    platforms.push({ name, handle: handle ?? '', followers: followers ?? 0 });
  };
  add(profile.platform as string | null, profile.social_handle as string | null, profile.follower_count as number | null);
  for (const extra of (Array.isArray(profile.additional_platforms) ? profile.additional_platforms : []) as ExtraPlatform[]) {
    add(extra.platform, extra.handle, extra.followers);
  }
  for (const connection of connections ?? []) {
    add(connection.platform === 'tiktok' ? 'TikTok' : 'Instagram', connection.username ? `@${connection.username}` : '', connection.follower_count as number | null);
  }

  const instagramRow = (connections ?? []).find(row => row.platform === 'instagram');
  let instagramToken: string | null = null;
  try {
    instagramToken = instagramRow?.access_token_enc ? decryptToken(instagramRow.access_token_enc as string) : null;
  } catch {
    instagramToken = null;
  }
  const media = await Promise.all((submissions ?? []).map(row => {
    const url = (row.content_url as string | null) || (row.submission_link as string | null) || '';
    const mediaId = row.metrics_source === 'instagram' ? (row.external_media_id as string | null) : null;
    return postMedia(url, (row.platform as string | null) ?? '', instagramToken ? { token: instagramToken, mediaId } : undefined)
      .catch(() => ({ cover: null, embedUrl: null, inlinePlayer: false }));
  }));

  const posts: MediaKitPost[] = (submissions ?? []).map((row, index) => {
    const campaign = campaignById.get(row.campaign_id as string);
    return {
      id: row.id as string,
      brand: (campaign?.client_name as string | undefined) ?? 'Brand',
      title: (campaign?.name as string | undefined) ?? (row.content_type as string | null) ?? 'Campaign content',
      platform: (row.platform as string | null) ?? '',
      url: (row.content_url as string | null) || (row.submission_link as string | null) || '',
      views: Number(row.views ?? 0),
      likes: Number(row.likes ?? 0),
      engagementRate: typeof row.engagement_rate === 'number' ? row.engagement_rate : null,
      approvedAt: row.approved_at as string | null,
      cover: media[index]?.cover ?? null,
      embedUrl: media[index]?.embedUrl ?? null,
      inlinePlayer: media[index]?.inlinePlayer ?? false,
    };
  });
  const withViews = posts.filter(post => post.views > 0);
  const avgViews = withViews.length ? Math.round(withViews.reduce((sum, post) => sum + post.views, 0) / withViews.length) : 0;
  const rates = posts.map(post => post.engagementRate).filter((rate): rate is number => typeof rate === 'number' && rate > 0);
  const engagementRate = rates.length
    ? Math.round((rates.reduce((sum, rate) => sum + rate, 0) / rates.length) * 10) / 10
    : (typeof profile.engagement_rate === 'number' && profile.engagement_rate > 0 ? Number(profile.engagement_rate) : null);

  return {
    creatorId,
    name: (profile.creator_name as string | null) || (profile.display_name as string | null) || 'Creator',
    handle: (profile.social_handle as string | null) ?? '',
    bio: (profile.bio as string | null) ?? '',
    categories: ((profile.content_categories as string[] | null) ?? []).filter(Boolean),
    university: profile.university as string | null,
    faculty: profile.faculty as string | null,
    province: profile.province as string | null,
    tier: (profile.creator_rank as string | null) || 'Bronze I',
    platforms,
    followers: platforms.reduce((sum, item) => sum + item.followers, 0),
    engagementRate,
    avgViews,
    posts,
    insight: insight
      ? {
          persona_title: insight.persona_title as string | null,
          persona_text: insight.persona_text as string | null,
          locations_title: insight.locations_title as string | null,
          locations_text: insight.locations_text as string | null,
          keywords: (insight.keywords as string[] | null) ?? [],
          strengths: (insight.strengths as string[] | null) ?? [],
          audience_source: insight.audience_source as string | null,
        }
      : null,
  };
}
