import type { CreatorRank } from './creator-performance';

export const onboardingPlatforms = ['Instagram', 'TikTok', 'YouTube', 'Facebook'] as const;
export type OnboardingPlatform = (typeof onboardingPlatforms)[number];

export interface AdditionalPlatform {
  platform: OnboardingPlatform;
  handle: string;
  url: string;
  followers: number;
}

export function normalizeAdditionalPlatforms(value: unknown): AdditionalPlatform[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map(item => ({
      platform: (onboardingPlatforms as readonly string[]).includes(String(item.platform)) ? item.platform as OnboardingPlatform : 'Instagram',
      handle: typeof item.handle === 'string' ? item.handle : '',
      url: typeof item.url === 'string' ? item.url : '',
      followers: Number(item.followers) || 0,
    }))
    .filter(item => item.handle.trim());
}

export type VerificationStatus = 'pending_review' | 'verified' | 'rejected';

export const onboardingContentCategories = [
  'Campus life',
  'Fashion',
  'Food',
  'Beauty',
  'Sports',
  'Events',
  'Study tips',
  'Student wellness',
  'Technology',
  'Travel',
] as const;

export interface CreatorProfileRecord {
  id?: string;
  userId: string;
  role: 'creator';
  creatorName?: string;
  university?: string;
  faculty?: string;
  bio?: string;
  language?: string;
  province?: string;
  country?: string;
  contentCategories: string[];
  isScholarshipStudent: boolean;
  platform: OnboardingPlatform;
  socialHandle: string;
  socialProfileUrl: string;
  followerCount: number;
  /** Platforms beyond the primary one (platform / socialHandle / followerCount). */
  additionalPlatforms: AdditionalPlatform[];
  engagementRate?: number;
  proofImageUrl?: string;
  verificationStatus: VerificationStatus;
  creatorRank: CreatorRank;
  onboardingCompleted: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export function calculateStartingRank(followerCount: number): Exclude<CreatorRank, 'Platinum'> {
  if (followerCount >= 60000) return 'Gold IV';
  if (followerCount >= 40000) return 'Gold III';
  if (followerCount >= 25000) return 'Gold II';
  if (followerCount >= 15000) return 'Gold I';
  if (followerCount >= 10000) return 'Silver IV';
  if (followerCount >= 7500) return 'Silver III';
  if (followerCount >= 5000) return 'Silver II';
  if (followerCount >= 3000) return 'Silver I';
  if (followerCount >= 1500) return 'Bronze IV';
  if (followerCount >= 700) return 'Bronze III';
  if (followerCount >= 300) return 'Bronze II';
  return 'Bronze I';
}

export function normalizeCreatorProfileRow(row: CreatorProfileRow): CreatorProfileRecord {
  return {
    id: row.id,
    userId: row.user_id,
    role: 'creator',
    creatorName: row.creator_name ?? undefined,
    university: row.university ?? undefined,
    faculty: row.faculty ?? undefined,
    bio: row.bio ?? undefined,
    language: row.language ?? undefined,
    province: row.province ?? undefined,
    country: row.country ?? undefined,
    contentCategories: row.content_categories ?? [],
    isScholarshipStudent: row.is_scholarship_student ?? false,
    platform: row.platform as OnboardingPlatform,
    socialHandle: row.social_handle,
    socialProfileUrl: row.social_profile_url,
    followerCount: row.follower_count,
    additionalPlatforms: normalizeAdditionalPlatforms(row.additional_platforms),
    engagementRate: row.engagement_rate ?? undefined,
    proofImageUrl: row.proof_image_url ?? undefined,
    verificationStatus: row.verification_status as VerificationStatus,
    creatorRank: row.creator_rank as CreatorRank,
    onboardingCompleted: row.onboarding_completed,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

export type CreatorProfileRow = {
  id?: string;
  user_id: string;
  role?: string;
  creator_name?: string | null;
  university?: string | null;
  faculty?: string | null;
  bio?: string | null;
  language?: string | null;
  province?: string | null;
  country?: string | null;
  content_categories?: string[] | null;
  is_scholarship_student?: boolean | null;
  platform: string;
  social_handle: string;
  social_profile_url: string;
  follower_count: number;
  additional_platforms?: unknown;
  engagement_rate: number | null;
  proof_image_url: string | null;
  verification_status: string;
  creator_rank: string;
  onboarding_completed: boolean;
  detected_follower_count?: number | null;
  manual_follower_count?: number | null;
  verification_notes?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};
