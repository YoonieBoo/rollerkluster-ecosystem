import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { CONNECTION_COLUMNS, syncConnection, type ConnectionRow } from '@/lib/social/sync';

// "Refresh now" for the signed-in creator (also called after they submit new
// content). At most once every 5 minutes per account, to stay inside the
// platforms' rate limits.
const MIN_INTERVAL_MS = 5 * 60 * 1000;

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

  const due = rows.filter(row => !row.last_synced_at || Date.now() - new Date(row.last_synced_at).getTime() > MIN_INTERVAL_MS);
  const results = [];
  for (const row of due) results.push(await syncConnection(adminClient, row));
  return NextResponse.json({ ok: true, results, skipped: rows.length - due.length });
}
