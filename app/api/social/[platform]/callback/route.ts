import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isPlatformConfigured, isSocialPlatform, siteUrl } from '@/lib/social/config';
import { encryptToken, verifyState, type ReturnTo } from '@/lib/social/crypto';
import { InstagramError, instagramConnect } from '@/lib/social/instagram';
import { tiktokExchangeCode, tiktokProfile } from '@/lib/social/tiktok';
import { CONNECTION_COLUMNS, syncConnection, type ConnectionRow } from '@/lib/social/sync';

// Where Instagram / TikTok send the creator after they allow (or cancel)
// access. Verifies the signed state, stores the encrypted token, runs a first
// sync and returns the creator to their profile.

export async function GET(request: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const url = new URL(request.url);
  let returnTo: ReturnTo = 'profile';
  const back = (creatorId: string | null, outcome: string, detail?: string) => {
    const query = `?social=${encodeURIComponent(outcome)}${detail ? `&detail=${encodeURIComponent(detail.slice(0, 200))}` : ''}`;
    if (!creatorId) return NextResponse.redirect(`${siteUrl}/dashboard${query}`);
    return NextResponse.redirect(returnTo === 'approved-content'
      ? `${siteUrl}/approved-content${query}`
      : `${siteUrl}/profile${query}#social`);
  };

  if (!isSocialPlatform(platform) || !isPlatformConfigured(platform)) return back(null, 'unavailable');
  const verified = verifyState(url.searchParams.get('state'), platform);
  if (!verified) return back(null, 'expired');
  const { creatorId } = verified;
  returnTo = verified.returnTo;
  // The creator pressed "Cancel" / "Don't allow".
  if (url.searchParams.get('error') || !url.searchParams.get('code')) return back(creatorId, 'cancelled');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return back(creatorId, 'error');
  const admin = createClient(supabaseUrl, serviceKey);

  try {
    const code = url.searchParams.get('code') as string;
    let row: Record<string, unknown>;
    if (platform === 'instagram') {
      const connection = await instagramConnect(code);
      row = {
        external_user_id: connection.instagramId,
        meta_user_id: connection.metaUserId,
        username: connection.username,
        follower_count: connection.followers,
        access_token_enc: encryptToken(connection.pageAccessToken),
        refresh_token_enc: null,
        token_expires_at: null,
        refresh_expires_at: null,
        scopes: connection.scopes,
      };
    } else {
      const token = await tiktokExchangeCode(code);
      const profile = await tiktokProfile(token.accessToken);
      row = {
        external_user_id: profile.id || token.openId,
        username: profile.username,
        follower_count: profile.followers,
        access_token_enc: encryptToken(token.accessToken),
        refresh_token_enc: encryptToken(token.refreshToken),
        token_expires_at: token.expiresAt.toISOString(),
        refresh_expires_at: token.refreshExpiresAt.toISOString(),
        scopes: token.scopes,
      };
    }

    const { data: saved, error } = await admin
      .from('social_connections')
      .upsert({ ...row, creator_id: creatorId, platform, connected_at: new Date().toISOString(), last_error: null }, { onConflict: 'creator_id,platform' })
      .select(CONNECTION_COLUMNS)
      .single();
    if (error || !saved) throw new Error(error?.message ?? 'Could not save the connection.');

    await syncConnection(admin, saved as ConnectionRow);
    return back(creatorId, 'connected');
  } catch (error) {
    console.error('SOCIAL CONNECT FAILED', platform, error);
    // No Instagram Creator/Business account linked to a Facebook Page was shared.
    if (error instanceof InstagramError && error.kind === 'no_instagram_page') return back(creatorId, 'no_instagram_page');
    // Pass the platform's reason along so the creator (and we) can see what went wrong.
    return back(creatorId, 'error', error instanceof Error ? error.message : undefined);
  }
}
