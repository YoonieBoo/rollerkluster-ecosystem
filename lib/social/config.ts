// Server-only settings for the Instagram / TikTok connections. Everything is
// off until the app keys are set in the environment (Vercel → Settings →
// Environment Variables):
//   INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET        (Meta: Instagram API with Instagram Login)
//   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET       (TikTok for Developers: Login Kit)
//   SOCIAL_TOKEN_SECRET   long random string; encrypts stored tokens and signs login state
//   CRON_SECRET           long random string; Vercel sends it to the daily sync job
//   SITE_URL              optional, defaults to the production URL below
// Redirect URIs to register with each platform:
//   {SITE_URL}/api/social/instagram/callback
//   {SITE_URL}/api/social/tiktok/callback

export type SocialPlatform = 'instagram' | 'tiktok';
export const SOCIAL_PLATFORMS: SocialPlatform[] = ['instagram', 'tiktok'];

export const siteUrl = (process.env.SITE_URL ?? 'https://rollerkluster-ecosystem.vercel.app').replace(/\/$/, '');
export const redirectUri = (platform: SocialPlatform) => `${siteUrl}/api/social/${platform}/callback`;

export const instagramConfig = {
  appId: process.env.INSTAGRAM_APP_ID ?? '',
  appSecret: process.env.INSTAGRAM_APP_SECRET ?? '',
  graphVersion: process.env.INSTAGRAM_GRAPH_VERSION ?? 'v23.0',
};

export const tiktokConfig = {
  clientKey: process.env.TIKTOK_CLIENT_KEY ?? '',
  clientSecret: process.env.TIKTOK_CLIENT_SECRET ?? '',
};

export const socialSecret = process.env.SOCIAL_TOKEN_SECRET ?? '';

export function isPlatformConfigured(platform: SocialPlatform) {
  if (!socialSecret) return false;
  if (platform === 'instagram') return Boolean(instagramConfig.appId && instagramConfig.appSecret);
  return Boolean(tiktokConfig.clientKey && tiktokConfig.clientSecret);
}

export const isSocialPlatform = (value: unknown): value is SocialPlatform =>
  value === 'instagram' || value === 'tiktok';
