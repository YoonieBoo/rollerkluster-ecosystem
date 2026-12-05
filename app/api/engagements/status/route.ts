import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { Engagement } from '@/lib/mock-data';
import { notifyCreator } from '@/lib/notify-creator';

type StatusRequest = {
  engagementId?: string;
  status?: Engagement['status'];
  fee?: number | null;
};

const allowedStatuses: Engagement['status'][] = ['matched', 'in_discussion', 'accepted', 'active', 'completed', 'declined'];

// What a creator may do to their own engagement. Everything else (starting
// work, completing, accepting a join request, setting a fee) belongs to the
// campaign owner.
function creatorMayChange(from: string, to: Engagement['status']) {
  // Respond to an invite.
  if ((from === 'matched' || from === 'in_discussion') && (to === 'accepted' || to === 'declined')) return true;
  // Withdraw their own join request.
  if (from === 'requested' && to === 'declined') return true;
  return false;
}
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function POST(request: Request) {
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return NextResponse.json({ error: 'Supabase server configuration is missing.' }, { status: 500 });
  }

  const authorization = request.headers.get('authorization');
  const accessToken = authorization?.replace(/^Bearer\s+/i, '');
  if (!accessToken) {
    return NextResponse.json({ error: 'Missing authentication token.' }, { status: 401 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return NextResponse.json({ error: 'Invalid authentication token.' }, { status: 401 });
  }

  const body = await request.json() as StatusRequest;
  if (!body.engagementId || !body.status || !allowedStatuses.includes(body.status)) {
    return NextResponse.json({ error: 'Valid engagementId and status are required.' }, { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);
  const { data: engagement, error: loadError } = await adminClient
    .from('engagements')
    .select('id, creator_id, campaign_id, status')
    .eq('id', body.engagementId)
    .maybeSingle();

  if (loadError) {
    return NextResponse.json({ error: loadError.message }, { status: 500 });
  }
  if (!engagement) {
    return NextResponse.json({ error: 'Engagement not found.' }, { status: 404 });
  }

  const metadataRole = typeof userData.user.user_metadata?.role === 'string' ? userData.user.user_metadata.role : '';
  const { data: platformUser } = await authClient
    .from('users')
    .select('role')
    .eq('id', userData.user.id)
    .maybeSingle();
  const storedRole = typeof platformUser?.role === 'string' ? platformUser.role : '';
  const role = metadataRole || storedRole;
  let ownsCampaign = false;
  if (role === 'brand' || role === 'admin') {
    const { data: campaign, error: campaignError } = await adminClient
      .from('campaigns')
      .select('brand_owner_id')
      .eq('id', engagement.campaign_id)
      .maybeSingle();
    if (campaignError) {
      return NextResponse.json({ error: campaignError.message }, { status: 500 });
    }
    ownsCampaign = role === 'admin' || campaign?.brand_owner_id === userData.user.id;
  }
  const isOwnEngagement = engagement.creator_id === userData.user.id;
  const canUpdate = ownsCampaign || (isOwnEngagement && creatorMayChange(engagement.status, body.status));
  if (!canUpdate) {
    return NextResponse.json({ error: 'You cannot update this invitation.' }, { status: 403 });
  }

  const update: { status: Engagement['status']; fee?: number | null } = { status: body.status };
  if (ownsCampaign && body.fee !== undefined) {
    if (body.fee !== null && (!Number.isFinite(body.fee) || body.fee < 0)) {
      return NextResponse.json({ error: 'Fee must be a positive number.' }, { status: 400 });
    }
    update.fee = body.fee;
  }

  const { error: updateError } = await adminClient
    .from('engagements')
    .update(update)
    .eq('id', body.engagementId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  // Tell the creator when the brand answers their join request.
  const answeredJoinRequest = ownsCampaign
    && engagement.status === 'requested'
    && (body.status === 'accepted' || body.status === 'declined');
  if (answeredJoinRequest) {
    const { data: campaign } = await adminClient
      .from('campaigns')
      .select('name')
      .eq('id', engagement.campaign_id)
      .maybeSingle();
    const campaignTitle = typeof campaign?.name === 'string' && campaign.name.trim() ? campaign.name : 'a campaign';
    const accepted = body.status === 'accepted';
    const notified = await notifyCreator(adminClient, engagement.creator_id, accepted
      ? {
          title: 'Join request accepted / คำขอเข้าร่วมได้รับการตอบรับ',
          body: `You're in! The brand accepted your request to join ${campaignTitle}.`,
          url: `/campaigns/${engagement.campaign_id}`,
        }
      : {
          title: 'Join request not accepted / คำขอเข้าร่วมไม่ได้รับการตอบรับ',
          body: `The brand did not accept your request to join ${campaignTitle} this time.`,
          url: '/my-campaigns',
        });
    return NextResponse.json({ ok: true, notified });
  }

  return NextResponse.json({ ok: true });
}
