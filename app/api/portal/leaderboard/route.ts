import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { calculateReadiness, type ReadinessReview, type ReadinessSubmission } from '@/lib/portal/readiness';

// Readiness Score for every creator, ranked. Any signed-in user may read it;
// it shows only what the creator directory already shows (name, university,
// categories, rank) plus the score.

type ProfileRow = {
  user_id: string;
  creator_name: string | null;
  display_name: string | null;
  bio: string | null;
  content_categories: string[] | null;
  university: string | null;
  social_handle: string | null;
  follower_count: number | null;
  verification_status: string | null;
  creator_rank: string | null;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  university: string | null;
  categories: string[];
  tier: string;
  score: number;
  onTime: number | null;
  rank: number;
};

export type LeaderboardResponse = {
  entries: LeaderboardEntry[];
  total: number;
  me: (LeaderboardEntry & { parts: ReturnType<typeof calculateReadiness>['parts'] }) | null;
};

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient: db, user } = caller.value;

  const [users, profiles, submissions, reviews, campaigns, briefs, connections, insights] = await Promise.all([
    db.from('users').select('id, role, avatar_url').eq('role', 'creator'),
    db.from('creator_profiles').select('user_id, creator_name, display_name, bio, content_categories, university, social_handle, follower_count, verification_status, creator_rank'),
    db.from('submissions').select('id, campaign_id, creator_ref, submitted_at, status'),
    db.from('reviews').select('submission_id, decision, approved, reviewed_at'),
    db.from('campaigns').select('id, campaign_end_date'),
    db.from('briefs').select('campaign_id, submission_deadline, updated_at').order('updated_at', { ascending: false }),
    db.from('social_connections').select('creator_id'),
    db.from('creator_ai_insights').select('creator_id'),
  ]);
  const failed = [users, profiles, submissions, reviews, campaigns, briefs, connections, insights].find(result => result.error);
  if (failed?.error) {
    console.error('LEADERBOARD LOAD FAILED', failed.error);
    return NextResponse.json({ error: 'Could not load the leaderboard.' }, { status: 500 });
  }

  const creatorIds = new Set((users.data ?? []).map(row => row.id as string));
  const avatarById = new Map((users.data ?? []).map(row => [row.id as string, Boolean(row.avatar_url)]));

  const deadlines = new Map<string, string>();
  for (const campaign of campaigns.data ?? []) {
    if (campaign.campaign_end_date) deadlines.set(campaign.id as string, String(campaign.campaign_end_date));
  }
  const briefSeen = new Set<string>();
  for (const brief of briefs.data ?? []) {
    const campaignId = brief.campaign_id as string;
    if (briefSeen.has(campaignId)) continue;
    briefSeen.add(campaignId);
    if (brief.submission_deadline) deadlines.set(campaignId, String(brief.submission_deadline));
  }

  const submissionsByCreator = new Map<string, ReadinessSubmission[]>();
  for (const row of submissions.data ?? []) {
    const creatorId = String(row.creator_ref ?? '');
    if (!creatorIds.has(creatorId)) continue;
    const list = submissionsByCreator.get(creatorId) ?? [];
    list.push({ id: row.id as string, campaign_id: String(row.campaign_id), submitted_at: row.submitted_at as string | null, status: row.status as string | null });
    submissionsByCreator.set(creatorId, list);
  }
  const allReviews = (reviews.data ?? []) as ReadinessReview[];
  const connectionCount = new Map<string, number>();
  for (const row of connections.data ?? []) {
    connectionCount.set(row.creator_id as string, (connectionCount.get(row.creator_id as string) ?? 0) + 1);
  }
  const withInsights = new Set((insights.data ?? []).map(row => row.creator_id as string));

  const scored = ((profiles.data ?? []) as ProfileRow[])
    .filter(profile => creatorIds.has(profile.user_id))
    .map(profile => {
      const readiness = calculateReadiness({
        profile,
        hasAvatar: avatarById.get(profile.user_id) ?? false,
        connectedAccounts: connectionCount.get(profile.user_id) ?? 0,
        hasAiInsights: withInsights.has(profile.user_id),
        submissions: submissionsByCreator.get(profile.user_id) ?? [],
        reviews: allReviews,
        deadlines,
      });
      return {
        id: profile.user_id,
        name: profile.creator_name || profile.display_name || profile.social_handle || 'Creator',
        university: profile.university,
        categories: (profile.content_categories ?? []).filter(Boolean),
        tier: profile.creator_rank || 'Bronze I',
        score: readiness.score,
        onTime: readiness.parts.onTime,
        parts: readiness.parts,
      };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const ranked = scored.map((entry, index) => ({ ...entry, rank: index + 1 }));
  const mine = ranked.find(entry => entry.id === user.id) ?? null;
  const response: LeaderboardResponse = {
    entries: ranked.slice(0, 100).map(entry => ({
      id: entry.id,
      name: entry.name,
      university: entry.university,
      categories: entry.categories,
      tier: entry.tier,
      score: entry.score,
      onTime: entry.onTime,
      rank: entry.rank,
    })),
    total: ranked.length,
    me: mine,
  };
  return NextResponse.json(response);
}
