import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// A creator asks to join an open campaign they were not invited to. The
// request is stored as an engagement with status 'requested'; the campaign
// owner accepts (-> 'accepted') or rejects (-> 'declined') it through
// /api/engagements/status.

type JoinRequest = {
  campaignId?: string;
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const openCampaignStatuses = ['pending', 'active', 'open'];

export async function POST(request: Request) {
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return NextResponse.json({ error: 'Supabase server configuration is missing.' }, { status: 500 });
  }

  const accessToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!accessToken) {
    return NextResponse.json({ error: 'Missing authentication token.' }, { status: 401 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return NextResponse.json({ error: 'Invalid authentication token.' }, { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);
  const { data: profile } = await adminClient
    .from('creator_profiles')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (!profile) {
    return NextResponse.json({ error: 'Only creators with a profile can request to join campaigns.' }, { status: 403 });
  }

  const body = await request.json() as JoinRequest;
  const campaignId = body.campaignId?.trim();
  if (!campaignId) {
    return NextResponse.json({ error: 'campaignId is required.' }, { status: 400 });
  }

  const { data: campaign, error: campaignError } = await adminClient
    .from('campaigns')
    .select('id, status')
    .eq('id', campaignId)
    .maybeSingle();
  if (campaignError) {
    return NextResponse.json({ error: campaignError.message }, { status: 500 });
  }
  if (!campaign || !openCampaignStatuses.includes(campaign.status)) {
    return NextResponse.json({ error: 'This campaign is not open for requests.' }, { status: 404 });
  }

  const { data: existing } = await adminClient
    .from('engagements')
    .select('id, status')
    .eq('campaign_id', campaignId)
    .eq('creator_id', userData.user.id)
    .maybeSingle();

  if (existing) {
    // A withdrawn or rejected request can be sent again; anything else
    // (already invited, already working on it) is left as it is.
    if (existing.status !== 'declined') {
      return NextResponse.json({ ok: true, engagementId: existing.id, status: existing.status });
    }
    const { error: reopenError } = await adminClient
      .from('engagements')
      .update({ status: 'requested' })
      .eq('id', existing.id);
    if (reopenError) {
      return NextResponse.json({ error: reopenError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, engagementId: existing.id, status: 'requested' });
  }

  const { data: inserted, error: insertError } = await adminClient
    .from('engagements')
    .insert({ campaign_id: campaignId, creator_id: userData.user.id, status: 'requested', match_score: null })
    .select('id, created_at')
    .single();
  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, engagementId: inserted.id, status: 'requested', createdAt: inserted.created_at });
}
