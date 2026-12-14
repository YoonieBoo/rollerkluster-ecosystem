import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { canManageCampaign, getRequestUser, type RequestUser } from '@/lib/server-auth';
import { notifyCreator } from '@/lib/notify-creator';

// Contact Brand: one message thread per (campaign, creator).
//   GET  ?campaignId&creatorId → that thread (marks the other side's messages read)
//   GET  (no params)           → the caller's threads with unread counts
//   POST { campaignId, creatorId?, body } → send
// Creators may only use threads for campaigns they are engaged in; brands
// only for campaigns they manage.

type MessageRow = {
  id: string;
  campaign_id: string;
  creator_id: string;
  sender_role: 'creator' | 'brand';
  body: string;
  created_at: string;
  read_at: string | null;
};

const COLUMNS = 'id, campaign_id, creator_id, sender_role, body, created_at, read_at';
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

async function resolveAccess(caller: RequestUser, campaignId: string, creatorIdParam: string | null) {
  const db = caller.adminClient;
  const { data: campaign } = await db.from('campaigns').select('id, name, client_name, brand_owner_id').eq('id', campaignId).maybeSingle();
  if (!campaign) return { error: 'Campaign not found.', status: 404 } as const;

  if (caller.role === 'creator') {
    const creatorId = caller.user.id;
    const { data: engagement } = await db
      .from('engagements')
      .select('id, status')
      .eq('campaign_id', campaignId)
      .eq('creator_id', creatorId)
      .neq('status', 'declined')
      .limit(1)
      .maybeSingle();
    if (!engagement) return { error: 'You can message brands of campaigns you are part of.', status: 403 } as const;
    return { campaign, creatorId, side: 'creator' as const };
  }

  if (!canManageCampaign(caller, campaign.brand_owner_id as string | null)) return { error: 'Not allowed.', status: 403 } as const;
  if (!creatorIdParam || !isUuid(creatorIdParam)) return { error: 'Choose a creator.', status: 400 } as const;
  return { campaign, creatorId: creatorIdParam, side: 'brand' as const };
}

async function threadSummary(db: SupabaseClient, caller: RequestUser) {
  if (caller.role === 'creator') {
    const { data } = await db.from('campaign_messages').select(COLUMNS).eq('creator_id', caller.user.id).order('created_at', { ascending: false }).limit(500);
    return summarize((data ?? []) as MessageRow[], 'creator');
  }
  const { data: campaigns } = await db.from('campaigns').select('id, brand_owner_id');
  const managed = (campaigns ?? []).filter(row => canManageCampaign(caller, row.brand_owner_id as string | null)).map(row => row.id as string);
  if (managed.length === 0) return [];
  const { data } = await db.from('campaign_messages').select(COLUMNS).in('campaign_id', managed).order('created_at', { ascending: false }).limit(1000);
  return summarize((data ?? []) as MessageRow[], 'brand');
}

function summarize(rows: MessageRow[], side: 'creator' | 'brand') {
  const threads = new Map<string, { campaignId: string; creatorId: string; lastAt: string; lastBody: string; unread: number }>();
  for (const row of rows) {
    const key = `${row.campaign_id}:${row.creator_id}`;
    const thread = threads.get(key) ?? { campaignId: row.campaign_id, creatorId: row.creator_id, lastAt: row.created_at, lastBody: row.body, unread: 0 };
    if (row.sender_role !== side && !row.read_at) thread.unread += 1;
    threads.set(key, thread);
  }
  return [...threads.values()];
}

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const db = caller.value.adminClient;
  const url = new URL(request.url);
  const campaignId = url.searchParams.get('campaignId');

  if (!campaignId) return NextResponse.json({ threads: await threadSummary(db, caller.value) });
  if (!isUuid(campaignId)) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });

  const access = await resolveAccess(caller.value, campaignId, url.searchParams.get('creatorId'));
  if ('error' in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const { data, error } = await db
    .from('campaign_messages')
    .select(COLUMNS)
    .eq('campaign_id', campaignId)
    .eq('creator_id', access.creatorId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) {
    console.error('MESSAGES LOAD FAILED', error);
    return NextResponse.json({ error: 'Could not load messages.' }, { status: 500 });
  }
  const otherSide = access.side === 'creator' ? 'brand' : 'creator';
  await db.from('campaign_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('campaign_id', campaignId)
    .eq('creator_id', access.creatorId)
    .eq('sender_role', otherSide)
    .is('read_at', null);

  return NextResponse.json({
    campaign: { id: access.campaign.id, name: access.campaign.name, brand: access.campaign.client_name },
    messages: data ?? [],
  });
}

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const db = caller.value.adminClient;

  const body = await request.json().catch(() => ({})) as { campaignId?: unknown; creatorId?: unknown; body?: unknown };
  const campaignId = String(body.campaignId ?? '');
  const text = String(body.body ?? '').trim();
  if (!isUuid(campaignId)) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
  if (!text) return NextResponse.json({ error: 'Write a message first.' }, { status: 400 });
  if (text.length > 4000) return NextResponse.json({ error: 'Messages can be up to 4,000 characters.' }, { status: 400 });

  const access = await resolveAccess(caller.value, campaignId, typeof body.creatorId === 'string' ? body.creatorId : null);
  if ('error' in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const { data, error } = await db.from('campaign_messages').insert({
    campaign_id: campaignId,
    creator_id: access.creatorId,
    sender_id: caller.value.user.id,
    sender_role: access.side,
    body: text,
  }).select(COLUMNS).single();
  if (error) {
    console.error('MESSAGE SEND FAILED', error);
    return NextResponse.json({ error: 'Could not send the message.' }, { status: 500 });
  }

  if (access.side === 'brand') {
    await notifyCreator(db, access.creatorId, {
      title: `Message from ${access.campaign.client_name ?? 'the brand'}`,
      body: text.slice(0, 140),
      url: '/submissions',
    }).catch(() => null);
  }
  return NextResponse.json({ message: data });
}
