import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isPlatformConfigured, isSocialPlatform, siteUrl } from '@/lib/social/config';
import { encryptToken, verifyState } from '@/lib/social/crypto';
import { instagramExchangeCode, instagramProfile } from '@/lib/social/instagram';
import { tiktokExchangeCode, tiktokProfile } from '@/lib/social/tiktok';
import { CONNECTION_COLUMNS, syncConnection, type ConnectionRow } from '@/lib/social/sync';

// Where Instagram / TikTok send the creator after they allow (or cancel)
// access. Verifies the signed state, stores the encrypted token, runs a first
// sync and returns the creator to their profile.

export async function GET(request: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const url = new URL(request.url);
  const back = (creatorId: string | null, outcome: string) =>
    NextResponse.redirect(creatorId
      ? `${siteUrl}/creators/${creatorId}?social=${encodeURIComponent(outcome)}#social`
      : `${siteUrl}/dashboard?social=${encodeURIComponent(outcome)}`);

  if (!isSocialPlatform(platform) || !isPlatformConfigured(platform)) return back(null, 'unavailable');
  const creatorId = verifyState(url.searchParams.get('state'), platform);
  if (!creatorId) return back(null, 'expired');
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
      const token = await instagramExchangeCode(code);
      const profile = await instagramProfile(token.accessToken);
      row = {
        external_user_id: profile.id || token.userId,
        username: profile.username,
        follower_count: profile.followers,
        access_token_enc: encryptToken(token.accessToken),
        refresh_token_enc: null,
        token_expires_at: token.expiresAt.toISOString(),
        refresh_expires_at: null,
        scopes: token.scopes,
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
    const message = error instanceof Error ? error.message : '';
    // Instagram personal accounts are refused by the API.
    return back(creatorId, /business|creator|professional/i.test(message) ? 'not_professional' : 'error');
  }
}
