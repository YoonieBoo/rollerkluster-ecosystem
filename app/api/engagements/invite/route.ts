import { NextResponse } from 'next/server';
import { canManageCampaign, getRequestUser, isBrandOrAdmin } from '@/lib/server-auth';
import { notifyCreator } from '@/lib/notify-creator';

type InviteRequest = {
  campaignId?: string;
  creatorId?: string;
  matchScore?: number;
  fee?: number | null;
};


export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient } = caller.value;
  if (!isBrandOrAdmin(caller.value.role)) {
    return NextResponse.json({ error: 'Only brand/admin users can send invitations.' }, { status: 403 });
  }

  const body = await request.json() as InviteRequest;
  const campaignId = body.campaignId?.trim();
  const creatorId = body.creatorId?.trim();
  const matchScore = Number.isFinite(body.matchScore) ? Math.round(body.matchScore ?? 82) : 82;
  if (!campaignId || !creatorId) {
    return NextResponse.json({ error: 'campaignId and creatorId are required.' }, { status: 400 });
  }
  const fee = typeof body.fee === 'number' && Number.isFinite(body.fee) && body.fee >= 0 ? body.fee : null;

  const { data: campaignOwner, error: campaignOwnerError } = await adminClient
    .from('campaigns')
    .select('brand_owner_id')
    .eq('id', campaignId)
    .maybeSingle();

  if (campaignOwnerError) {
    return NextResponse.json({ error: campaignOwnerError.message }, { status: 500 });
  }
  if (!campaignOwner) {
    return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
  }
  if (!canManageCampaign(caller.value, campaignOwner.brand_owner_id)) {
    return NextResponse.json({ error: 'You can only invite creators to campaigns you manage.' }, { status: 403 });
  }

  const { error: inviteError } = await adminClient
    .from('engagements')
    .upsert(
      {
        campaign_id: campaignId,
        creator_id: creatorId,
        match_score: matchScore,
        status: 'matched',
        ...(fee !== null ? { fee } : {}),
      },
      { onConflict: 'campaign_id,creator_id', ignoreDuplicates: true },
    );

  if (inviteError) {
    return NextResponse.json({ error: inviteError.message }, { status: 500 });
  }

  const { data: campaign } = await adminClient
    .from('campaigns')
    .select('name, client_name')
    .eq('id', campaignId)
    .maybeSingle();
  const campaignTitle = typeof campaign?.name === 'string' && campaign.name.trim() ? campaign.name : 'A campaign';
  const brandName = typeof campaign?.client_name === 'string' && campaign.client_name.trim() ? campaign.client_name : 'A brand';
  const feeText = fee !== null ? ` Fee: ฿${fee.toLocaleString('en-US')}.` : '';

  // LINE + browser push, whichever the creator has set up.
  const notified = await notifyCreator(adminClient, creatorId, {
    title: 'New campaign invite / คำเชิญแคมเปญใหม่',
    body: `${brandName} invited you to ${campaignTitle}.${feeText} Open RollerKluster to reply.`,
    url: '/notifications',
  });

  return NextResponse.json({ ok: true, notified });
}
