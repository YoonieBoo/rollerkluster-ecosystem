import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { parseMetaSignedRequest } from '@/lib/social/meta-signed-request';

// Meta calls this when a creator removes RollerKluster from their Instagram
// settings ("Apps and websites"). We delete their stored token.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const data = parseMetaSignedRequest(form?.get('signed_request')?.toString() ?? null);
  if (!data?.user_id) return NextResponse.json({ error: 'Invalid signed request.' }, { status: 400 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    await createClient(supabaseUrl, serviceKey)
      .from('social_connections')
      .delete()
      .eq('platform', 'instagram')
      .eq('external_user_id', String(data.user_id));
  }
  return NextResponse.json({ ok: true });
}
