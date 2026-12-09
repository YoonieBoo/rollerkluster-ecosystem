import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { CONNECTION_COLUMNS, syncConnection, type ConnectionRow } from '@/lib/social/sync';

// "Refresh now" for the signed-in creator (also called after they submit new
// content, and when they open Approved content). At most once every 5 minutes
// per account to stay inside the platforms' rate limits — except when the
// creator has a post on that platform that has never been synced (e.g. they
// submitted it right after connecting); then 30 seconds is enough.
const MIN_INTERVAL_MS = 5 * 60 * 1000;
const NEW_POST_INTERVAL_MS = 30 * 1000;
const urlMatchesPlatform: Record<string, RegExp> = { instagram: /instagram\.com/i, tiktok: /tiktok\.com/i };

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;

  const { data } = await adminClient
    .from('social_connections')
    .select(`${CONNECTION_COLUMNS}, last_synced_at`)
    .eq('creator_id', user.id);
  const rows = (data ?? []) as (ConnectionRow & { last_synced_at: string | null })[];
  if (rows.length === 0) return NextResponse.json({ ok: true, results: [] });

  const { data: unsynced } = await adminClient
    .from('submissions')
    .select('content_url, submission_link')
    .eq('creator_ref', user.id)
    .is('metrics_synced_at', null);
  const hasNewPost = (platform: string) => ((unsynced ?? []) as { content_url: string | null; submission_link: string | null }[])
    .some(item => urlMatchesPlatform[platform]?.test(item.content_url || item.submission_link || ''));

  const due = rows.filter(row => {
    if (!row.last_synced_at) return true;
    const since = Date.now() - new Date(row.last_synced_at).getTime();
    return since > MIN_INTERVAL_MS || (hasNewPost(row.platform) && since > NEW_POST_INTERVAL_MS);
  });
  const results = [];
  for (const row of due) results.push(await syncConnection(adminClient, row));
  return NextResponse.json({ ok: true, results, skipped: rows.length - due.length });
}
