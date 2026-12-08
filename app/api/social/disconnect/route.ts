import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { isSocialPlatform } from '@/lib/social/config';

// Removes the creator's stored token. Numbers already fetched stay on their
// submissions; they just stop updating.
export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const body = await request.json().catch(() => ({})) as { platform?: string };
  if (!isSocialPlatform(body.platform)) return NextResponse.json({ error: 'Unknown platform.' }, { status: 400 });

  const { error } = await caller.value.adminClient
    .from('social_connections')
    .delete()
    .eq('creator_id', caller.value.user.id)
    .eq('platform', body.platform);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
