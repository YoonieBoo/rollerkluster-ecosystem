import { NextResponse } from 'next/server';
import { canManageCampaign, getRequestUser } from '@/lib/server-auth';
import { notifyCreator } from '@/lib/notify-creator';
import { AUTO_SOURCES, engagementRate } from '@/lib/submission-metrics';

// A brand / campaign manager reviews a content submission. Done on the server
// so that, in one place:
//   1. the review is saved (and the caller hears about it if it is not),
//   2. approving content completes the creator's engagement for that
//      campaign — which is what moves the fee into "Earned" on Revenue,
//   3. the creator's new rank is saved (a brand cannot edit a creator's rows
//      from the browser, so this used to be silently dropped),
//   4. the creator is told.

const reviewStatuses = ['approved', 'needs_changes', 'rejected', 'pending_review'];
// Only these submission columns can be changed by a review.
const reviewFields = [
  'status', 'views', 'impressions', 'likes', 'comments', 'shares', 'saves',
  'engagement_rate', 'cpi_score', 'staff_feedback', 'rejected_reason',
  'reviewed_at', 'approved_at',
] as const;
// Ranks look like 'Bronze I' … 'Diamond IV' (see CreatorRank in lib/creator-performance.ts).
const isCreatorRank = (rank: string) => /^(Bronze|Silver|Gold) (I|II|III|IV)$|^Platinum$/.test(rank);

type ReviewRequest = {
  submissionId?: string;
  patch?: Record<string, unknown>;
  creatorRank?: string;
};

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;

  const body = await request.json() as ReviewRequest;
  const submissionId = body.submissionId?.trim();
  const status = typeof body.patch?.status === 'string' ? body.patch.status : '';
  if (!submissionId || !reviewStatuses.includes(status)) {
    return NextResponse.json({ error: 'submissionId and a valid review status are required.' }, { status: 400 });
  }

  const { data: submission, error: loadError } = await adminClient
    .from('submissions')
    .select('id, campaign_id, creator_ref, status, metrics_source, views, impressions, likes, comments, shares, saves, engagement_rate, cpi_score')
    .eq('id', submissionId)
    .maybeSingle();
  if (loadError) return NextResponse.json({ error: loadError.message }, { status: 500 });
  if (!submission) return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });

  const { data: campaign } = await adminClient
    .from('campaigns')
    .select('id, name, brand_owner_id')
    .eq('id', submission.campaign_id)
    .maybeSingle();
  if (!campaign) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
  if (!canManageCampaign(caller.value, campaign.brand_owner_id)) {
    return NextResponse.json({ error: 'You can only review content for campaigns you manage.' }, { status: 403 });
  }

  const update: Record<string, unknown> = { reviewed_by: user.id };
  for (const field of reviewFields) {
    if (body.patch && field in body.patch) update[field] = body.patch[field];
  }

  // Numbers typed in by the reviewer. Ignored for posts synced from a
  // connected account (the next sync would overwrite them anyway); otherwise
  // labelled "Entered by reviewer" when they actually change something.
  const metricKeys = ['views', 'impressions', 'likes', 'comments', 'shares', 'saves', 'engagement_rate', 'cpi_score'];
  if (AUTO_SOURCES.includes(String(submission.metrics_source))) {
    for (const key of metricKeys) delete update[key];
  } else {
    const changed = metricKeys.some(key => key in update && update[key] !== null && update[key] !== undefined
      && Number(update[key]) !== Number((submission as Record<string, unknown>)[key] ?? NaN));
    if (changed) {
      if (!('engagement_rate' in update) || update.engagement_rate === null || update.engagement_rate === undefined) {
        update.engagement_rate = engagementRate({
          views: update.views as number | null, likes: update.likes as number | null,
          comments: update.comments as number | null, shares: update.shares as number | null, saves: update.saves as number | null,
        });
      }
      update.metrics_source = 'reviewer';
      update.metrics_synced_at = new Date().toISOString();
    }
  }
  const { data: saved, error: saveError } = await adminClient
    .from('submissions')
    .update(update)
    .eq('id', submissionId)
    .select('*')
    .single();
  if (saveError || !saved) {
    return NextResponse.json({ error: saveError?.message ?? 'The review was not saved.' }, { status: 500 });
  }

  const creatorId = typeof submission.creator_ref === 'string' ? submission.creator_ref : '';
  const isCreatorUuid = /^[0-9a-f-]{36}$/i.test(creatorId);
  let engagementCompleted = false;
  let rankSaved = false;

  if (status === 'approved' && isCreatorUuid) {
    const { data: completed, error: engagementError } = await adminClient
      .from('engagements')
      .update({ status: 'completed' })
      .eq('campaign_id', String(submission.campaign_id))
      .eq('creator_id', creatorId)
      .in('status', ['accepted', 'active'])
      .select('id');
    if (engagementError) console.error('ENGAGEMENT COMPLETE FAILED', engagementError);
    engagementCompleted = (completed?.length ?? 0) > 0;

    if (body.creatorRank && isCreatorRank(body.creatorRank)) {
      const [usersResult, profileResult] = await Promise.all([
        adminClient.from('users').update({ creator_rank: body.creatorRank }).eq('id', creatorId),
        adminClient.from('creator_profiles').update({ creator_rank: body.creatorRank }).eq('user_id', creatorId),
      ]);
      if (usersResult.error) console.error('RANK SAVE FAILED (users)', usersResult.error);
      if (profileResult.error) console.error('RANK SAVE FAILED (creator_profiles)', profileResult.error);
      rankSaved = !usersResult.error && !profileResult.error;
    }
  }

  if (isCreatorUuid && status !== 'pending_review' && status !== submission.status) {
    const campaignTitle = typeof campaign.name === 'string' && campaign.name.trim() ? campaign.name : 'your campaign';
    const messages: Record<string, { title: string; body: string }> = {
      approved: {
        title: 'Content approved / เนื้อหาได้รับการอนุมัติ',
        body: `Your content for ${campaignTitle} was approved.`,
      },
      needs_changes: {
        title: 'Changes requested / ขอให้แก้ไขเนื้อหา',
        body: `The brand asked for changes to your content for ${campaignTitle}.`,
      },
      rejected: {
        title: 'Content not approved / เนื้อหาไม่ได้รับการอนุมัติ',
        body: `Your content for ${campaignTitle} was not approved.`,
      },
    };
    const message = messages[status];
    if (message) {
      await notifyCreator(adminClient, creatorId, { ...message, url: status === 'approved' ? '/approved-content' : '/submissions' }).catch(error => {
        console.error('REVIEW NOTIFY FAILED', error);
      });
    }
  }

  return NextResponse.json({ ok: true, submission: saved, engagementCompleted, rankSaved });
}
