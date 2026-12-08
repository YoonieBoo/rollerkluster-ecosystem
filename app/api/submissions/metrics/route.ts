import { NextResponse } from 'next/server';
import { canManageCampaign, getRequestUser } from '@/lib/server-auth';
import { AUTO_SOURCES, engagementRate, METRIC_FIELDS, parseMetric, type MetricField } from '@/lib/submission-metrics';

// Enter a post's numbers by hand, for posts that aren't synced from a
// connected Instagram / TikTok account.
//   * the creator, for their own submission → labelled "Self-reported"
//   * a brand / campaign manager of the campaign → labelled "Entered by reviewer"
// Numbers fetched automatically can't be overwritten here.
export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const submissionId = typeof body.submissionId === 'string' ? body.submissionId : '';
  if (!submissionId) return NextResponse.json({ error: 'submissionId is required.' }, { status: 400 });

  const metrics: Partial<Record<MetricField, number | null>> = {};
  for (const field of METRIC_FIELDS) {
    if (!(field in body)) continue;
    const parsed = parseMetric(body[field]);
    if (parsed === undefined) return NextResponse.json({ error: `${field} must be a whole number of 0 or more.` }, { status: 400 });
    metrics[field] = parsed;
  }
  if (Object.keys(metrics).length === 0) return NextResponse.json({ error: 'No numbers were sent.' }, { status: 400 });

  const { data: submission } = await adminClient
    .from('submissions')
    .select('id, campaign_id, creator_ref, metrics_source')
    .eq('id', submissionId)
    .maybeSingle();
  if (!submission) return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });

  const isOwner = submission.creator_ref === user.id;
  let isReviewer = false;
  if (!isOwner) {
    const { data: campaign } = await adminClient.from('campaigns').select('brand_owner_id').eq('id', submission.campaign_id).maybeSingle();
    isReviewer = Boolean(campaign) && canManageCampaign(caller.value, campaign?.brand_owner_id);
  }
  if (!isOwner && !isReviewer) return NextResponse.json({ error: 'You cannot edit this submission.' }, { status: 403 });
  if (AUTO_SOURCES.includes(String(submission.metrics_source))) {
    return NextResponse.json({ error: 'These numbers come from the connected account and update automatically.' }, { status: 409 });
  }

  const update = {
    ...metrics,
    impressions: metrics.views ?? null,
    engagement_rate: engagementRate(metrics),
    metrics_source: isOwner ? 'self_reported' : 'reviewer',
    metrics_synced_at: new Date().toISOString(),
  };
  const { data: saved, error } = await adminClient.from('submissions').update(update).eq('id', submissionId).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, submission: saved });
}
