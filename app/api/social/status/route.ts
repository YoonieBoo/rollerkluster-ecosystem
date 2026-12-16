import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { isConnectLive, isPlatformConfigured, SOCIAL_PLATFORMS } from '@/lib/social/config';

// The signed-in creator's Instagram / TikTok connection status (never tokens).
export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;

  const { data } = await adminClient
    .from('social_connections')
    .select('platform, username, follower_count, last_synced_at, last_error, connected_at')
    .eq('creator_id', user.id);

  const platforms = Object.fromEntries(SOCIAL_PLATFORMS.map(platform => {
    const row = (data ?? []).find(item => item.platform === platform);
    return [platform, {
      // "configured" = a creator can start connecting now (keys set AND the app is approved).
      configured: isPlatformConfigured(platform) && isConnectLive(platform, user.email),
      connected: Boolean(row),
      username: row?.username ?? null,
      followerCount: row?.follower_count ?? null,
      lastSyncedAt: row?.last_synced_at ?? null,
      lastError: row?.last_error ?? null,
    }];
  }));
  return NextResponse.json({ platforms });
}
