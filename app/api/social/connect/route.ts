import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { isConnectLive, isPlatformConfigured, isSocialPlatform } from '@/lib/social/config';
import { signState } from '@/lib/social/crypto';
import { instagramAuthorizeUrl } from '@/lib/social/instagram';
import { tiktokAuthorizeUrl } from '@/lib/social/tiktok';

// Returns the platform's login URL for the signed-in creator. The browser then
// goes there; the platform sends the creator back to /api/social/{platform}/callback.
export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  if (caller.value.role !== 'creator') {
    return NextResponse.json({ error: 'Only creator accounts can connect social accounts.' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({})) as { platform?: string; returnTo?: string };
  if (!isSocialPlatform(body.platform)) return NextResponse.json({ error: 'Unknown platform.' }, { status: 400 });
  if (!isPlatformConfigured(body.platform) || !isConnectLive(body.platform, caller.value.user.email)) {
    return NextResponse.json({ error: 'This connection is not available yet.' }, { status: 503 });
  }

  const state = signState(caller.value.user.id, body.platform, body.returnTo === 'approved-content' ? 'approved-content' : 'profile');
  const url = body.platform === 'instagram' ? instagramAuthorizeUrl(state) : tiktokAuthorizeUrl(state);
  return NextResponse.json({ url });
}
