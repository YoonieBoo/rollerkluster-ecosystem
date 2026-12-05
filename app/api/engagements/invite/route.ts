import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { notifyCreator } from '@/lib/notify-creator';

type InviteRequest = {
  campaignId?: string;
  creatorId?: string;
  matchScore?: number;
  fee?: number | null;
};


const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function POST(request: Request) {
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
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

  const metadataRole = typeof userData.user.user_metadata?.role === 'string' ? userData.user.user_metadata.role : '';
  const { data: platformUser } = await authClient
    .from('users')
    .select('role')
    .eq('id', userData.user.id)
    .maybeSingle();
  const storedRole = typeof platformUser?.role === 'string' ? platformUser.role : '';
  const role = metadataRole || storedRole;
  if (role !== 'brand' && role !== 'admin') {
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

  const adminClient = supabaseServiceRoleKey
    ? createClient(supabaseUrl, supabaseServiceRoleKey)
    : authClient;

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
  if (role !== 'admin' && campaignOwner.brand_owner_id !== userData.user.id) {
    return NextResponse.json({ error: 'You can only invite creators to your own brand campaigns.' }, { status: 403 });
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

  if (!supabaseServiceRoleKey) {
    return NextResponse.json({ ok: true, notified: false, reason: 'SUPABASE_SERVICE_ROLE_KEY is required to notify creators.' });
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
