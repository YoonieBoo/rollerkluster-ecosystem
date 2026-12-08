// Server-only settings for the Instagram / TikTok connections. Everything is
// off until the app keys are set in the environment (Vercel → Settings →
// Environment Variables):
//   META_APP_ID, META_APP_SECRET   (Meta app → App settings → Basic: App ID / App secret;
//                                   Instagram connects through "API setup with Facebook login")
//   META_LOGIN_CONFIG_ID           optional: Facebook Login for Business configuration id
//   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET       (TikTok for Developers: Login Kit)
//   SOCIAL_TOKEN_SECRET   long random string; encrypts stored tokens and signs login state
//   CRON_SECRET           long random string; Vercel sends it to the daily sync job
//   SITE_URL              optional, defaults to the production URL below
// Redirect URIs to register with each platform:
//   {SITE_URL}/api/social/instagram/callback
//   {SITE_URL}/api/social/tiktok/callback

export type SocialPlatform = 'instagram' | 'tiktok';

// Values pasted into Vercel can pick up a stray line break or space (a
// leading newline made TikTok reject the client key), so trim every setting.
const env = (key: string) => (process.env[key] ?? '').trim();
export const SOCIAL_PLATFORMS: SocialPlatform[] = ['instagram', 'tiktok'];

export const siteUrl = (env('SITE_URL') || 'https://rollerkluster-ecosystem.vercel.app').replace(/\/$/, '');
export const redirectUri = (platform: SocialPlatform) => `${siteUrl}/api/social/${platform}/callback`;

export const metaConfig = {
  appId: env('META_APP_ID'),
  appSecret: env('META_APP_SECRET'),
  configId: env('META_LOGIN_CONFIG_ID'),
  graphVersion: env('META_GRAPH_VERSION') || 'v23.0',
};

export const tiktokConfig = {
  clientKey: env('TIKTOK_CLIENT_KEY'),
  clientSecret: env('TIKTOK_CLIENT_SECRET'),
};

export const socialSecret = env('SOCIAL_TOKEN_SECRET');

export function isPlatformConfigured(platform: SocialPlatform) {
  if (!socialSecret) return false;
  if (platform === 'instagram') return Boolean(metaConfig.appId && metaConfig.appSecret);
  return Boolean(tiktokConfig.clientKey && tiktokConfig.clientSecret);
}

export const isSocialPlatform = (value: unknown): value is SocialPlatform =>
  value === 'instagram' || value === 'tiktok';
