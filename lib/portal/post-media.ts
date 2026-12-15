import { instagramMediaCover, instagramShortcode } from '@/lib/social/instagram';
import { tiktokVideoId } from '@/lib/social/tiktok';

// Server-only. How to show a submitted post in the portfolio.
//   TikTok: TikTok's official player (shows the real cover frame and plays
//     in place). TikTok's public oEmbed no longer returns cover images.
//   Instagram: the cover comes from the creator's connected account (Meta
//     gives no covers for other posts without app review); the official
//     embed page plays it.
// Cover links expire after a while, so they are fetched fresh, never stored.

export type PostMedia = { cover: string | null; embedUrl: string | null; inlinePlayer: boolean };

const NONE: PostMedia = { cover: null, embedUrl: null, inlinePlayer: false };

export async function postMedia(
  url: string,
  platform: string,
  instagram?: { token: string; mediaId: string | null },
): Promise<PostMedia> {
  if (!url) return NONE;
  if (/tiktok\.com/i.test(url) || platform.toLowerCase() === 'tiktok') {
    const id = await tiktokVideoId(url).catch(() => null);
    if (!id) return NONE;
    return { cover: null, embedUrl: `https://www.tiktok.com/player/v1/${id}?rel=0&description=0&music_info=0`, inlinePlayer: true };
  }
  if (/instagram\.com/i.test(url) || platform.toLowerCase() === 'instagram') {
    const code = instagramShortcode(url);
    const cover = instagram?.mediaId ? await instagramMediaCover(instagram.token, instagram.mediaId) : null;
    return { cover, embedUrl: code ? `https://www.instagram.com/p/${code}/embed` : null, inlinePlayer: false };
  }
  return NONE;
}
