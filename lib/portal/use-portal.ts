'use client';

import { useMemo } from 'react';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { useUiStore } from '@/lib/ui-store';
import { calculateCreatorRank, normalizeSubmissionStatus, type CreatorRank } from '@/lib/creator-performance';
import type { Campaign, Engagement, Submission } from '@/lib/mock-data';

/** Where a job (an accepted campaign) is in the 4 steps: 1 accepted, 2 content, 3 review, 4 done. */
export type JobState = 'draft_needed' | 'revision' | 'in_review' | 'done';

export type Job = {
  engagement: Engagement;
  campaign: Campaign;
  submissions: Submission[];
  latest?: Submission;
  state: JobState;
  step: 1 | 2 | 3 | 4;
  deadline?: string;
  fee: number;
};

const ACTIVE_ENGAGEMENT = new Set<Engagement['status']>(['accepted', 'active', 'completed']);
export const INVITE_STATUSES = new Set<Engagement['status']>(['matched', 'in_discussion']);

function submittedTime(submission: Submission) {
  return new Date(submission.submissionDate ?? submission.submittedAt).getTime();
}

function jobState(engagement: Engagement, latest?: Submission): JobState {
  if (engagement.status === 'completed') return 'done';
  if (!latest) return 'draft_needed';
  const status = normalizeSubmissionStatus(latest.status);
  if (status === 'approved') return 'done';
  if (status === 'needs_changes' || status === 'rejected') return 'revision';
  return 'in_review';
}

const STEP: Record<JobState, Job['step']> = { draft_needed: 2, revision: 2, in_review: 3, done: 4 };

/** Everything the creator portal pages need, derived once from the app data. */
export function usePortal() {
  const app = useCurrentCreator();
  const { creatorProfile, sessionEmail } = useUiStore();
  const { creator, creatorEngagements, campaigns, submissions } = app;

  return useMemo(() => {
    const campaignById = new Map(campaigns.map(campaign => [campaign.id, campaign]));
    const mySubmissions = creator ? submissions.filter(submission => submission.creatorId === creator.id) : [];

    const jobs: Job[] = creatorEngagements
      .filter(engagement => ACTIVE_ENGAGEMENT.has(engagement.status))
      .map((engagement): Job | null => {
        const campaign = campaignById.get(engagement.campaignId);
        if (!campaign) return null;
        const jobSubmissions = mySubmissions
          .filter(submission => submission.campaignId === engagement.campaignId)
          .sort((a, b) => submittedTime(b) - submittedTime(a));
        const latest = jobSubmissions[0];
        const state = jobState(engagement, latest);
        return {
          engagement,
          campaign,
          submissions: jobSubmissions,
          latest,
          state,
          step: STEP[state],
          deadline: campaign.deadline ?? campaign.endDate,
          fee: engagement.fee ?? 0,
        };
      })
      .filter((job): job is Job => job !== null);

    const invites = creatorEngagements
      .filter(engagement => INVITE_STATUSES.has(engagement.status))
      .map(engagement => ({ engagement, campaign: campaignById.get(engagement.campaignId) }))
      .filter((item): item is { engagement: Engagement; campaign: Campaign } => Boolean(item.campaign));

    const activeJobs = jobs.filter(job => job.state !== 'done');
    const rankState = calculateCreatorRank(mySubmissions, (creatorProfile?.creatorRank as CreatorRank | undefined) ?? 'Bronze I');
    const tier: string = creatorProfile?.creatorRank ?? rankState.currentRank;
    const handle = creator?.platforms[0]?.handle ?? '';
    const followers = creator?.platforms.reduce((sum, platform) => sum + (platform.followers || 0), 0) ?? 0;

    return {
      ...app,
      creatorProfile,
      sessionEmail,
      campaignById,
      mySubmissions,
      jobs,
      activeJobs,
      invites,
      tier,
      rankState,
      handle,
      followers,
      displayName: creator?.name ?? (sessionEmail.split('@')[0] || 'Creator'),
    };
  }, [app, campaigns, creator, creatorEngagements, creatorProfile, sessionEmail, submissions]);
}

export type Portal = ReturnType<typeof usePortal>;
