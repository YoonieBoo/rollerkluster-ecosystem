// Readiness Score /100, as in the creator portal design:
//   Profile & AI verified 25%, On-time delivery 30%, Content quality 25%,
//   Consistency 20%.
// Pure functions: used by the server leaderboard route. A part with no data
// yet (e.g. nothing reviewed) counts as 0 and is reported as null so the UI
// can say "no data yet" instead of showing a misleading 0%.

export const READINESS_WEIGHTS = { profile: 25, onTime: 30, quality: 25, consistency: 20 } as const;
export const CONSISTENCY_WEEKS = 8;

export type ReadinessProfile = {
  creator_name?: string | null;
  bio?: string | null;
  content_categories?: string[] | null;
  university?: string | null;
  social_handle?: string | null;
  follower_count?: number | null;
  verification_status?: string | null;
};

export type ReadinessSubmission = {
  id: string;
  campaign_id: string;
  submitted_at: string | null;
  status: string | null;
};

export type ReadinessReview = { submission_id: string; decision: string | null; approved: boolean | null; reviewed_at: string | null };

export type ReadinessInput = {
  profile: ReadinessProfile;
  hasAvatar: boolean;
  connectedAccounts: number;
  hasAiInsights: boolean;
  submissions: ReadinessSubmission[];
  reviews: ReadinessReview[];
  /** campaign id → content due date (YYYY-MM-DD) */
  deadlines: Map<string, string>;
  now?: Date;
};

export type ReadinessParts = {
  /** 0..1 or null when there is no data yet */
  profile: number;
  onTime: number | null;
  quality: number | null;
  consistency: number;
};

export type Readiness = { score: number; parts: ReadinessParts };

function filled(value: unknown) {
  if (Array.isArray(value)) return value.filter(Boolean).length > 0;
  if (typeof value === 'number') return value > 0;
  return typeof value === 'string' && value.trim().length > 0;
}

export function profilePart(input: Pick<ReadinessInput, 'profile' | 'hasAvatar' | 'connectedAccounts' | 'hasAiInsights'>) {
  const { profile } = input;
  const checks: [boolean, number][] = [
    [filled(profile.creator_name), 1],
    [filled(profile.bio), 1],
    [filled(profile.content_categories), 1],
    [filled(profile.university), 1],
    [filled(profile.social_handle), 1],
    [filled(profile.follower_count), 1],
    [input.hasAvatar, 1],
    [profile.verification_status === 'verified', 3],
    [input.connectedAccounts > 0, 2],
    [input.hasAiInsights, 2],
  ];
  const total = checks.reduce((sum, [, weight]) => sum + weight, 0);
  const earned = checks.reduce((sum, [ok, weight]) => sum + (ok ? weight : 0), 0);
  return earned / total;
}

/** Share of campaigns whose first submission arrived by the due date (end of that day, Bangkok time). */
export function onTimePart(submissions: ReadinessSubmission[], deadlines: Map<string, string>) {
  const firstByCampaign = new Map<string, number>();
  for (const submission of submissions) {
    if (!submission.submitted_at) continue;
    const at = new Date(submission.submitted_at).getTime();
    const previous = firstByCampaign.get(submission.campaign_id);
    if (previous === undefined || at < previous) firstByCampaign.set(submission.campaign_id, at);
  }
  let counted = 0;
  let onTime = 0;
  for (const [campaignId, at] of firstByCampaign) {
    const deadline = deadlines.get(campaignId);
    if (!deadline) continue;
    const dueEnd = new Date(`${deadline.slice(0, 10)}T23:59:59+07:00`).getTime();
    if (!Number.isFinite(dueEnd)) continue;
    counted += 1;
    if (at <= dueEnd) onTime += 1;
  }
  return counted === 0 ? null : onTime / counted;
}

/** Share of reviewed submissions approved on their first review (no changes asked). */
export function qualityPart(submissions: ReadinessSubmission[], reviews: ReadinessReview[]) {
  const ids = new Set(submissions.map(submission => submission.id));
  const firstReview = new Map<string, ReadinessReview>();
  for (const review of reviews) {
    if (!ids.has(review.submission_id)) continue;
    const previous = firstReview.get(review.submission_id);
    const at = review.reviewed_at ? new Date(review.reviewed_at).getTime() : 0;
    const previousAt = previous?.reviewed_at ? new Date(previous.reviewed_at).getTime() : Infinity;
    if (!previous || at < previousAt) firstReview.set(review.submission_id, review);
  }
  // Submissions approved without a review row (older data) still count as first-pass approvals.
  let reviewed = 0;
  let firstPass = 0;
  for (const submission of submissions) {
    const review = firstReview.get(submission.id);
    const status = (submission.status ?? '').toLowerCase();
    if (review) {
      reviewed += 1;
      const decision = (review.decision ?? '').toLowerCase();
      if (decision === 'approved' || (decision === '' && review.approved === true)) firstPass += 1;
    } else if (status === 'approved') {
      reviewed += 1;
      firstPass += 1;
    } else if (status === 'needs_changes' || status === 'changes_requested' || status === 'rejected') {
      reviewed += 1;
    }
  }
  return reviewed === 0 ? null : firstPass / reviewed;
}

/** Share of the last 8 weeks with at least one submission. */
export function consistencyPart(submissions: ReadinessSubmission[], now = new Date()) {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const start = now.getTime() - CONSISTENCY_WEEKS * weekMs;
  const weeks = new Set<number>();
  for (const submission of submissions) {
    if (!submission.submitted_at) continue;
    const at = new Date(submission.submitted_at).getTime();
    if (at < start || at > now.getTime()) continue;
    weeks.add(Math.floor((at - start) / weekMs));
  }
  return weeks.size / CONSISTENCY_WEEKS;
}

export function calculateReadiness(input: ReadinessInput): Readiness {
  const parts: ReadinessParts = {
    profile: profilePart(input),
    onTime: onTimePart(input.submissions, input.deadlines),
    quality: qualityPart(input.submissions, input.reviews),
    consistency: consistencyPart(input.submissions, input.now),
  };
  const score =
    parts.profile * READINESS_WEIGHTS.profile +
    (parts.onTime ?? 0) * READINESS_WEIGHTS.onTime +
    (parts.quality ?? 0) * READINESS_WEIGHTS.quality +
    parts.consistency * READINESS_WEIGHTS.consistency;
  return { score: Math.round(score), parts };
}
