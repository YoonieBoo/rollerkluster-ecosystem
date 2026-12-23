import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { CONNECTION_COLUMNS, syncConnection, updateProfileFollowers, type ConnectionRow } from '@/lib/social/sync';
import { isDiscoveryConfigured, syncInstagramPublic } from '@/lib/social/instagram-discovery';

// Daily job (vercel.json → crons). Vercel calls it with
// "Authorization: Bearer $CRON_SECRET"; anything else is refused.
export const maxDuration = 300;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data, error } = await admin.from('social_connections').select(CONNECTION_COLUMNS);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results = [];
  for (const row of (data ?? []) as ConnectionRow[]) results.push(await syncConnection(admin, row));

  // Instagram creators who haven't connected: public followers / likes / comments.
  const publicResults = [];
  if (isDiscoveryConfigured()) {
    const connected = new Set(((data ?? []) as ConnectionRow[]).filter(row => row.platform === 'instagram').map(row => row.creator_id));
    const [{ data: primary }, { data: extra }] = await Promise.all([
      admin.from('creator_profiles').select('user_id').ilike('platform', 'instagram'),
      admin.from('creator_profiles').select('user_id').contains('additional_platforms', [{ platform: 'Instagram' }]),
    ]);
    const creatorIds = [...new Set([...(primary ?? []), ...(extra ?? [])].map(row => String(row.user_id)))].filter(id => !connected.has(id));
    for (const creatorId of creatorIds) {
      publicResults.push(await syncInstagramPublic(admin, creatorId, followers => updateProfileFollowers(admin, creatorId, 'instagram', followers)));
    }
  }

  return NextResponse.json({
    ok: true,
    accounts: results.length,
    failed: results.filter(result => result.error).length,
    postsUpdated: results.reduce((sum, result) => sum + result.postsUpdated, 0),
    publicInstagram: {
      creators: publicResults.length,
      failed: publicResults.filter(result => result.error).length,
      postsUpdated: publicResults.reduce((sum, result) => sum + result.postsUpdated, 0),
    },
  });
}
