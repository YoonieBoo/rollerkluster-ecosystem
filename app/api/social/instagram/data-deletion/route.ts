import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { siteUrl } from '@/lib/social/config';
import { parseMetaSignedRequest } from '@/lib/social/meta-signed-request';

// Meta calls this when a creator asks Instagram to delete the data we got from
// it. We delete the stored token and the Instagram numbers on their
// submissions, and answer in the format Meta requires (status URL + code).
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const data = parseMetaSignedRequest(form?.get('signed_request')?.toString() ?? null);
  if (!data?.user_id) return NextResponse.json({ error: 'Invalid signed request.' }, { status: 400 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    const admin = createClient(supabaseUrl, serviceKey);
    const { data: rows } = await admin
      .from('social_connections')
      .delete()
      .eq('platform', 'instagram')
      .eq('external_user_id', String(data.user_id))
      .select('creator_id');
    for (const row of rows ?? []) {
      await admin.from('submissions').update({
        views: null, impressions: null, likes: null, comments: null, shares: null, saves: null,
        engagement_rate: null, external_media_id: null, metrics_source: null, metrics_synced_at: null,
      }).eq('creator_ref', row.creator_id).eq('metrics_source', 'instagram');
    }
  }

  const confirmationCode = randomBytes(6).toString('hex');
  return NextResponse.json({
    url: `${siteUrl}/privacy?deletion=${confirmationCode}#removing-your-data`,
    confirmation_code: confirmationCode,
  });
}
