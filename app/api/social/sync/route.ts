import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { CONNECTION_COLUMNS, syncConnection, type ConnectionRow } from '@/lib/social/sync';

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
  return NextResponse.json({
    ok: true,
    accounts: results.length,
    failed: results.filter(result => result.error).length,
    postsUpdated: results.reduce((sum, result) => sum + result.postsUpdated, 0),
  });
}
