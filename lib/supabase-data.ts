import { postApi } from './api-client';
import { supabase } from './supabase-client';
import { normalizeAdditionalPlatforms } from './creator-onboarding';
import type { Campaign, Creator, Engagement, Submission } from './mock-data';

type CampaignRow = {
  id: string;
  brand_owner_id: string | null;
  name: string;
  client_name: string;
  status: string;
  created_at: string | null;
  updated_at: string | null;
  campaign_start_date: string | null;
  campaign_end_date: string | null;
};

type CreatorSubmissionRow = {
  id: string;
  creator_ref: string;
  campaign_id: string;
  submission_link: string;
  submitted_at: string | null;
  platform: Submission['platform'] | null;
  content_url: string | null;
  content_type: string | null;
  note: string | null;
  status: string;
  views: number | null;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  engagement_rate: number | null;
  cpi_score: number | null;
  staff_feedback: string | null;
  approved_at: string | null;
  rejected_reason: string | null;
  metrics_source?: string | null;
  metrics_synced_at?: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
};

type CreatorProfileDirectoryRow = {
  user_id: string;
  creator_name: string | null;
  university: string | null;
  faculty: string | null;
  bio: string | null;
  content_categories: string[] | null;
  is_scholarship_student: boolean | null;
  platform: string;
  social_handle: string;
  social_profile_url: string | null;
  follower_count: number;
  additional_platforms?: unknown;
  engagement_rate: number | null;
  verification_status: string;
  creator_rank: string;
  onboarding_completed: boolean;
  created_at: string | null;
};

type EngagementRow = {
  id: string;
  campaign_id: string;
  creator_id: string;
  match_score: number | null;
  status: string;
  fee?: number | string | null;
  created_at: string | null;
};

type BriefRow = {
  id: string;
  campaign_id: string;
  objective: string | null;
  target_audience: string | null;
  content_direction: string | null;
  platforms: string[] | null;
  poster_image_urls: string[] | null;
  raw_brief: string | null;
  submission_deadline?: string | null;
  updated_at: string | null;
};

type AcceptanceCriteriaRow = {
  campaign_id: string;
  key_messages: string[] | null;
  brand_rules_do: string[] | null;
  brand_rules_dont: string[] | null;
  hashtags: string[] | null;
  mentions: string[] | null;
  cta: string | null;
};

type PlatformUserDirectoryRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string | null;
  created_at: string | null;
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function hasSupabaseConfig() {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function isValidUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function fetchCreatorSubmissions() {
  const rows = await supabaseRequest<CreatorSubmissionRow[]>('/rest/v1/submissions?select=*&order=submitted_at.desc');
  console.log('SUBMISSION LOADED FROM SUPABASE', rows.length);
  return rows.map(mapSubmissionFromRow);
}

// Campaign briefs are authored in the operations app (RollerKluster) and
// stored in the shared `briefs` / `acceptance_criteria` tables — this app
// must read the real thing rather than keeping its own separate copy of
// brief content, so the two apps can never show a creator something
// different from what a manager actually wrote.
type KlustersBriefExtras = {
  budget?: number;
  target_niches?: string[];
  min_followers?: number;
  goals?: string[];
  requirements?: string[];
};

/** Brief fields only this app writes (see insertCampaign). */
function getRawBriefExtras(raw: string | null): KlustersBriefExtras {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { klusters?: KlustersBriefExtras };
    return parsed.klusters && typeof parsed.klusters === 'object' ? parsed.klusters : {};
  } catch {
    return {};
  }
}

function getRawBriefStatus(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { status?: string };
    return parsed.status ?? null;
  } catch {
    return null;
  }
}

/**
 * brandOwnerId limits the list to that brand's campaigns. includeUnowned also
 * adds campaigns with no brand owner (created in RollerKluster) — for
 * campaign managers, who look after those.
 */
export async function fetchCampaigns(brandOwnerId?: string, options: { includeUnowned?: boolean } = {}) {
  const owner = brandOwnerId ? encodeURIComponent(brandOwnerId) : '';
  const ownerFilter = !owner
    ? ''
    : options.includeUnowned
      ? `&or=(brand_owner_id.eq.${owner},brand_owner_id.is.null)`
      : `&brand_owner_id=eq.${owner}`;
  const rows = await supabaseRequest<CampaignRow[]>(`/rest/v1/campaigns?select=*&order=created_at.desc${ownerFilter}`);

  if (rows.length === 0) return [];

  const idFilter = `in.(${rows.map((r) => r.id).join(',')})`;
  const [briefRows, criteriaRows] = await Promise.all([
    supabaseRequest<BriefRow[]>(
      `/rest/v1/briefs?select=id,campaign_id,objective,target_audience,content_direction,platforms,poster_image_urls,raw_brief,submission_deadline,updated_at&campaign_id=${idFilter}&order=updated_at.desc`
    ).catch(() => []),
    supabaseRequest<AcceptanceCriteriaRow[]>(
      `/rest/v1/acceptance_criteria?select=campaign_id,key_messages,brand_rules_do,brand_rules_dont,hashtags,mentions,cta&campaign_id=${idFilter}`
    ).catch(() => []),
  ]);

  // Keep only the latest brief per campaign (a campaign can have more than
  // one row if it was edited before RollerKluster's update-vs-insert lookup
  // found the existing one) — already ordered by updated_at desc above.
  const briefByCampaignId = new Map<string, BriefRow>();
  for (const brief of briefRows) {
    if (!briefByCampaignId.has(brief.campaign_id)) {
      briefByCampaignId.set(brief.campaign_id, brief);
    }
  }
  const criteriaByCampaignId = new Map(criteriaRows.map((c) => [c.campaign_id, c] as const));

  return rows.map((row) =>
    mapCampaignFromRow(row, briefByCampaignId.get(row.id), criteriaByCampaignId.get(row.id))
  );
}

export async function insertCampaign(campaign: Campaign, brandOwnerId: string) {
  const row = await supabaseRequest<CampaignRow[]>('/rest/v1/campaigns?select=*', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      brand_owner_id: brandOwnerId,
      name: campaign.title,
      client_name: campaign.brand,
      status: denormalizeCampaignStatus(campaign.status),
      campaign_start_date: campaign.startDate,
      campaign_end_date: campaign.endDate,
    }),
  });
  const saved = row[0];

  // Everything else the brand typed (description, goals, platforms, budget…)
  // goes in a published brief — the same place RollerKluster keeps it, so
  // both apps show creators the same brief. Previously it was never saved,
  // so the campaign came back with placeholder text after a reload.
  const publishedAt = new Date().toISOString();
  const rawBrief = {
    status: 'published',
    published_at: publishedAt,
    campaign_id: saved.id,
    objective: campaign.description,
    goal: campaign.goals.join('\n'),
    audience: campaign.targetAudience ?? '',
    target_audience: campaign.targetAudience ?? '',
    content_direction: campaign.contentType,
    platforms: campaign.targetPlatforms,
    submission_deadline: campaign.endDate,
    contact_support: '',
    poster_image_urls: [],
    // Fields only this app uses; RollerKluster ignores them.
    klusters: {
      budget: campaign.budget,
      target_niches: campaign.targetNiches,
      min_followers: campaign.minFollowers,
      goals: campaign.goals,
      requirements: campaign.requirements,
    },
  };
  try {
    const briefRows = await supabaseRequest<BriefRow[]>('/rest/v1/briefs?select=id,campaign_id,objective,target_audience,content_direction,platforms,poster_image_urls,raw_brief,updated_at', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        campaign_id: saved.id,
        raw_brief: JSON.stringify(rawBrief),
        objective: campaign.description || null,
        target_audience: campaign.targetAudience ?? null,
        content_direction: campaign.contentType || null,
        platforms: campaign.targetPlatforms,
        submission_deadline: campaign.endDate || null,
      }),
    });
    return mapCampaignFromRow(saved, briefRows[0]);
  } catch (error) {
    // Don't leave a campaign behind without its brief — the brand will retry.
    await supabaseRequest(`/rest/v1/campaigns?id=eq.${encodeURIComponent(saved.id)}`, { method: 'DELETE' }).catch(() => undefined);
    throw new Error(`The campaign brief could not be saved, so the campaign was not created. ${error instanceof Error ? error.message : ''}`.trim());
  }
}

type CreatorStats = { completed: number; total: number; approved: number; reviewed: number };

// completedEngagements and approvalRate used to be hardcoded (always 0, or a
// binary 90/0 based on verification_status) rather than reflecting any real
// activity. Both have real source data — engagements.status and
// submissions.status — so compute them for real instead.
function buildCreatorStats(engagementRows: EngagementRow[], submissionRows: CreatorSubmissionRow[]) {
  const statsById = new Map<string, CreatorStats>();
  const get = (id: string) => {
    let stats = statsById.get(id);
    if (!stats) {
      stats = { completed: 0, total: 0, approved: 0, reviewed: 0 };
      statsById.set(id, stats);
    }
    return stats;
  };

  for (const row of engagementRows) {
    const stats = get(row.creator_id);
    stats.total += 1;
    if (row.status === 'completed') stats.completed += 1;
  }

  for (const row of submissionRows) {
    if (row.status !== 'approved' && row.status !== 'rejected') continue;
    const stats = get(row.creator_ref);
    stats.reviewed += 1;
    if (row.status === 'approved') stats.approved += 1;
  }

  return statsById;
}

export async function fetchSignedUpCreators() {
  if (!supabase) return [];

  const [{ data: profileRows, error: profileError }, { data: userRows, error: usersError }, engagementRows, submissionRows] = await Promise.all([
    // creator_directory = onboarded profiles without contact details (email,
    // phone, LINE). Readable by every signed-in user; creator_profiles itself
    // is only readable by the creator and by brands.
    supabase
      .from('creator_directory')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('users')
      .select('id, email, full_name, avatar_url, role, created_at')
      .eq('role', 'creator'),
    supabaseRequest<EngagementRow[]>('/rest/v1/engagements?select=creator_id,status').catch(() => []),
    supabaseRequest<CreatorSubmissionRow[]>('/rest/v1/submissions?select=creator_ref,status').catch(() => []),
  ]);
  if (profileError) {
    console.error('CREATOR DIRECTORY LOAD FAILED', profileError);
  }
  if (usersError) {
    console.error('CREATOR DIRECTORY USERS LOAD FAILED', usersError);
  }

  const statsById = buildCreatorStats(engagementRows, submissionRows);

  const profiles = (profileRows ?? []) as CreatorProfileDirectoryRow[];
  const users = (userRows ?? []) as PlatformUserDirectoryRow[];
  const usersById = new Map((userRows ?? []).map((user) => [(user as PlatformUserDirectoryRow).id, user as PlatformUserDirectoryRow]));
  const profiledCreators = profiles.map(profile =>
    mapCreatorProfileToCreator(profile, usersById.get(profile.user_id), statsById.get(profile.user_id))
  );
  const profiledCreatorIds = new Set(profiledCreators.map(creator => creator.id));
  const usersWithoutProfiles = users
    .filter(user => !profiledCreatorIds.has(user.id))
    .map(user => mapUserToSignedUpCreator(user, statsById.get(user.id)));

  return [...profiledCreators, ...usersWithoutProfiles];
}

export async function fetchEngagements() {
  const rows = await supabaseRequest<EngagementRow[]>('/rest/v1/engagements?select=*&order=created_at.desc');
  return rows.map(mapEngagementFromRow);
}

export async function insertCreatorSubmission(submission: Submission) {
  if (!isValidUuid(submission.campaignId)) {
    throw new Error('Please select a valid campaign before submitting.');
  }

  const row = await supabaseRequest<CreatorSubmissionRow[]>('/rest/v1/submissions?select=*', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(mapSubmissionToInsert(submission)),
  });
  console.log('SUBMISSION SAVED TO SUPABASE', row[0]?.id);
  return mapSubmissionFromRow(row[0]);
}

/**
 * Save a brand / campaign manager review through the server, which also
 * completes the creator's engagement and saves their rank on approval.
 */
/** Numbers typed in by hand (creator: self-reported; reviewer: entered by reviewer). */
export async function saveSubmissionMetrics(
  submissionId: string,
  metrics: { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null },
) {
  const result = await postApi<{ submission: CreatorSubmissionRow }>('/api/submissions/metrics', { submissionId, ...metrics });
  return mapSubmissionFromRow(result.submission);
}

export async function reviewCreatorSubmission(
  submissionId: string,
  updates: Partial<Submission> & { reviewedBy?: string },
  creatorRank?: string,
) {
  const result = await postApi<{ submission: CreatorSubmissionRow; engagementCompleted: boolean }>(
    '/api/submissions/review',
    { submissionId, patch: mapSubmissionToUpdate(updates), creatorRank },
  );
  return { submission: mapSubmissionFromRow(result.submission), engagementCompleted: result.engagementCompleted };
}

function mapEngagementFromRow(row: EngagementRow): Engagement {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    creatorId: row.creator_id,
    // null = no AI match behind this engagement (e.g. a creator's join request)
    matchScore: row.match_score ?? 0,
    status: row.status as Engagement['status'],
    fee: row.fee === null || row.fee === undefined || row.fee === '' ? undefined : Number(row.fee),
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapSubmissionFromRow(row: CreatorSubmissionRow): Submission {
  const contentUrl = row.content_url ?? row.submission_link;
  return {
    id: row.id,
    creatorId: row.creator_ref,
    campaignId: row.campaign_id,
    title: row.content_type || contentUrl,
    link: contentUrl,
    notes: row.note ?? '',
    platform: row.platform ?? 'Instagram',
    contentUrl,
    contentType: row.content_type ?? undefined,
    submissionDate: dateOnly(row.submitted_at),
    status: normalizeDbStatus(row.status),
    submittedAt: dateOnly(row.submitted_at) ?? new Date().toISOString().slice(0, 10),
    reviewedAt: dateOnly(row.reviewed_at),
    reviewNotes: row.staff_feedback ?? undefined,
    views: row.views ?? undefined,
    impressions: row.impressions ?? undefined,
    likes: row.likes ?? undefined,
    comments: row.comments ?? undefined,
    shares: row.shares ?? undefined,
    saves: row.saves ?? undefined,
    engagementRate: row.engagement_rate ?? undefined,
    cpiScore: row.cpi_score ?? undefined,
    staffFeedback: row.staff_feedback ?? undefined,
    approvedAt: dateOnly(row.approved_at),
    rejectedReason: row.rejected_reason ?? undefined,
    metricsSource: row.metrics_source ?? undefined,
    metricsSyncedAt: row.metrics_synced_at ?? undefined,
  };
}

// RollerKluster's array-ish columns aren't consistently stored as real
// Postgres arrays — e.g. key_messages has come back as a JSON-stringified
// string ('["a","b"]') rather than a native array on some rows, while
// brand_rules_do/hashtags/mentions on the same row were real arrays.
// Spreading a string with `...` iterates it character-by-character, which
// is exactly what produced garbled single-letter "requirements" — so every
// array-typed field read from these tables goes through this first.
function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string' && v.length > 0);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return toStringArray(parsed);
    } catch {
      return [value];
    }
  }
  return [];
}

function mapCampaignFromRow(row: CampaignRow, brief?: BriefRow, criteria?: AcceptanceCriteriaRow): Campaign {
  // Only trust the brief's real content once a manager has actually
  // published it (see RollerKluster's Publish Brief action) — a draft may
  // be half-written, so creators should keep seeing the generic fallback
  // text until it's finished, same as before this brief was connected.
  const isPublished = brief ? getRawBriefStatus(brief.raw_brief) === 'published' : false;
  const extras = isPublished ? getRawBriefExtras(brief?.raw_brief ?? null) : {};
  const extraList = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : []);

  const platforms = toStringArray(brief?.platforms);
  const posterImages = toStringArray(brief?.poster_image_urls);
  const hashtags = toStringArray(criteria?.hashtags);
  const mentions = toStringArray(criteria?.mentions);
  const keyMessages = toStringArray(criteria?.key_messages);
  const brandRulesDo = toStringArray(criteria?.brand_rules_do);
  const brandRulesDont = toStringArray(criteria?.brand_rules_dont);

  return {
    id: row.id,
    brandOwnerId: row.brand_owner_id ?? undefined,
    title: row.name,
    description:
      (isPublished && brief?.objective) ||
      (isPublished && brief?.target_audience && `${brief.objective ?? ''} ${brief.target_audience}`.trim()) ||
      `${row.client_name} campaign brief`,
    brand: row.client_name,
    budget: typeof extras.budget === 'number' && Number.isFinite(extras.budget) ? extras.budget : 0,
    briefReady: isPublished,
    startDate: dateOnly(row.campaign_start_date ?? row.created_at) ?? new Date().toISOString().slice(0, 10),
    endDate: dateOnly(row.campaign_end_date ?? row.created_at) ?? new Date().toISOString().slice(0, 10),
    deadline: dateOnly(brief?.submission_deadline ?? row.campaign_end_date ?? null) ?? undefined,
    targetNiches: extraList(extras.target_niches).length ? extraList(extras.target_niches) : ['Creator Campus'],
    targetPlatforms: (isPublished && platforms.length ? platforms : undefined) ?? ['Instagram', 'TikTok', 'Facebook'],
    minFollowers: typeof extras.min_followers === 'number' ? extras.min_followers : 0,
    contentType: (isPublished && brief?.content_direction) || 'Creator content',
    goals: extraList(extras.goals).length
      ? extraList(extras.goals)
      : (isPublished && brief?.objective ? [brief.objective] : undefined) ?? ['Create content according to the campaign brief.'],
    requirements: extraList(extras.requirements).length ? extraList(extras.requirements) : ['Submit a published content link for review.'],
    targetAudience: isPublished ? brief?.target_audience ?? undefined : undefined,
    keyMessages: isPublished && keyMessages.length > 0 ? keyMessages : undefined,
    brandRulesDo: isPublished && brandRulesDo.length > 0 ? brandRulesDo : undefined,
    brandRulesDont: isPublished && brandRulesDont.length > 0 ? brandRulesDont : undefined,
    hashtags: isPublished && hashtags.length > 0 ? hashtags : undefined,
    mentions: isPublished && mentions.length > 0 ? mentions : undefined,
    cta: isPublished ? criteria?.cta ?? undefined : undefined,
    posterImages: isPublished && posterImages.length > 0 ? posterImages : undefined,
    status: mapCampaignStatus(row.status),
    createdAt: dateOnly(row.created_at) ?? new Date().toISOString().slice(0, 10),
  };
}

function mapCreatorProfileToCreator(
  profile: CreatorProfileDirectoryRow,
  user?: PlatformUserDirectoryRow,
  stats?: CreatorStats
): Creator {
  const handle = normalizeHandle(profile.social_handle);
  const platform = normalizeCreatorPlatform(profile.platform);
  const followers = profile.follower_count ?? 0;
  const engagementRate = Number(profile.engagement_rate ?? 0);
  const score = calculateProfileReadinessScore(followers, engagementRate, profile.verification_status);
  const displayName = profile.creator_name || user?.full_name || user?.email || handle.replace(/^@/, '') || 'Signed-up creator';
  const contentCategories = profile.content_categories?.filter(Boolean) ?? ['Campus life'];

  return {
    id: profile.user_id,
    name: displayName,
    avatar: user?.avatar_url ?? undefined,
    bio: profile.bio || `${platform} creator signed up for brand collaborations through RollerKluster.`,
    niche: contentCategories[0] ?? 'Creator Campus',
    contentCategories,
    isScholarshipStudent: profile.is_scholarship_student ?? false,
    university: profile.university ?? undefined,
    faculty: profile.faculty ?? undefined,
    verificationStatus: profile.verification_status,
    platforms: [
      {
        name: platform,
        followers,
        handle,
        username: handle.replace(/^@/, ''),
        url: profile.social_profile_url ?? undefined,
      },
      ...normalizeAdditionalPlatforms(profile.additional_platforms).map(extra => ({
        name: extra.platform as Creator['platforms'][number]['name'],
        followers: extra.followers,
        handle: normalizeHandle(extra.handle),
        username: normalizeHandle(extra.handle).replace(/^@/, ''),
        url: extra.url || undefined,
      })),
    ],
    engagementRate,
    verified: profile.verification_status === 'verified',
    approvalStatus: 'approved',
    portfolioItems: [],
    trainingCompleted: profile.onboarding_completed ? ['Creator onboarding'] : [],
    engagementHistory: [],
    badge: badgeFromCreatorRank(profile.creator_rank),
    reputationScore: score,
    completedEngagements: stats?.completed ?? 0,
    totalEngagements: stats?.total ?? 0,
    // No real per-content quality signal exists yet (submissions.cpi_score
    // and engagement_rate are unpopulated) — keeping this as a neutral
    // placeholder rather than inventing a formula with no real data behind it.
    contentQualityScore: profile.verification_status === 'verified' ? 4.2 : 3.5,
    approvalRate: stats && stats.reviewed > 0 ? Math.round((stats.approved / stats.reviewed) * 100) : 0,
    evaluations: [],
    joinedDate: dateOnly(profile.created_at) ?? new Date().toISOString().slice(0, 10),
  };
}

function mapUserToSignedUpCreator(user: PlatformUserDirectoryRow, stats?: CreatorStats): Creator {
  const handle = normalizeHandle((user.email ?? user.full_name ?? 'creator').split('@')[0]);
  const displayName = user.full_name || user.email || 'Signed-up creator';

  return {
    id: user.id,
    name: displayName,
    avatar: user.avatar_url ?? undefined,
    bio: 'Creator account signed up for brand collaborations through RollerKluster.',
    niche: 'Creator Campus',
    contentCategories: ['Campus life'],
    isScholarshipStudent: false,
    platforms: [
      {
        name: 'Instagram',
        followers: 0,
        handle,
        username: handle.replace(/^@/, ''),
      },
    ],
    engagementRate: 0,
    verified: false,
    approvalStatus: 'approved',
    portfolioItems: [],
    trainingCompleted: [],
    engagementHistory: [],
    badge: 'Bronze1',
    reputationScore: 35,
    completedEngagements: stats?.completed ?? 0,
    totalEngagements: stats?.total ?? 0,
    contentQualityScore: 3.5,
    approvalRate: stats && stats.reviewed > 0 ? Math.round((stats.approved / stats.reviewed) * 100) : 0,
    evaluations: [],
    joinedDate: dateOnly(user.created_at) ?? new Date().toISOString().slice(0, 10),
  };
}

function normalizeHandle(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '@creator';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

function normalizeCreatorPlatform(value: string): Creator['platforms'][number]['name'] {
  if (value === 'TikTok' || value === 'Instagram' || value === 'YouTube' || value === 'Facebook') return value;
  return 'Instagram';
}

function badgeFromCreatorRank(rank: string): Creator['badge'] {
  if (rank) return rank as Creator['badge'];
  return 'Bronze1';
}

function calculateProfileReadinessScore(followers: number, engagementRate: number, verificationStatus: string) {
  const followerScore = Math.min(35, Math.round(followers / 1500));
  const engagementScore = Math.min(35, Math.round(engagementRate * 5));
  const verificationScore = verificationStatus === 'verified' ? 20 : 8;
  return Math.min(96, Math.max(35, followerScore + engagementScore + verificationScore));
}

function mapCampaignStatus(status: string): Campaign['status'] {
  if (status === 'active') return 'in_progress';
  if (status === 'pending') return 'open';
  if (status === 'completed') return 'completed';
  if (status === 'draft') return 'draft';
  return 'open';
}

function denormalizeCampaignStatus(status: Campaign['status']) {
  if (status === 'in_progress') return 'active';
  return status;
}

function mapSubmissionToInsert(submission: Submission) {
  const contentUrl = submission.contentUrl ?? submission.link;
  return {
    id: submission.id,
    creator_ref: submission.creatorId,
    campaign_id: submission.campaignId,
    submission_link: contentUrl,
    platform: submission.platform ?? 'Instagram',
    content_url: contentUrl,
    content_type: submission.contentType ?? submission.title,
    note: submission.notes || null,
    status: 'pending_review',
    submitted_at: submission.submissionDate ?? submission.submittedAt,
  };
}

function mapSubmissionToUpdate(submission: Partial<Submission> & { reviewedBy?: string }) {
  return removeUndefined({
    status: submission.status ? denormalizeStatus(submission.status) : undefined,
    views: submission.views,
    impressions: submission.impressions,
    likes: submission.likes,
    comments: submission.comments,
    shares: submission.shares,
    saves: submission.saves,
    engagement_rate: submission.engagementRate,
    cpi_score: submission.cpiScore,
    staff_feedback: submission.staffFeedback ?? submission.reviewNotes,
    rejected_reason: submission.rejectedReason,
    reviewed_at: submission.reviewedAt,
    approved_at: submission.approvedAt,
    reviewed_by: submission.reviewedBy,
  });
}

function normalizeDbStatus(status: string): Submission['status'] {
  if (status === 'Pending Review') return 'pending_review';
  if (status === 'Approved') return 'approved';
  if (status === 'Needs Changes') return 'needs_changes';
  if (status === 'Rejected') return 'rejected';
  if (status === 'submitted') return 'pending_review';
  if (status === 'changes_requested') return 'needs_changes';
  return status as Submission['status'];
}

function denormalizeStatus(status: Submission['status']) {
  if (status === 'submitted') return 'pending_review';
  if (status === 'changes_requested') return 'needs_changes';
  return status;
}

async function supabaseRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const session = supabase ? (await supabase.auth.getSession()).data.session : null;
  const accessToken = session?.access_token ?? supabaseAnonKey;

  const response = await fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase request failed: ${response.status} ${detail}`);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function dateOnly(value?: string | null) {
  if (!value) return undefined;
  return value.slice(0, 10);
}

function removeUndefined<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}
