import type { CreatorRank } from './creator-performance';

export const onboardingPlatforms = ['Instagram', 'TikTok', 'YouTube', 'Facebook'] as const;
export type OnboardingPlatform = (typeof onboardingPlatforms)[number];

// Sign-up questions merged in from the rollerkluster.com form (stored in English).
export const STUDY_YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5+', 'Graduated'];
export const NATIONALITIES = [
  { en: 'Thai', th: 'ไทย' },
  { en: 'Myanmar', th: 'เมียนมา' },
  { en: 'Chinese', th: 'จีน' },
  { en: 'Vietnamese', th: 'เวียดนาม' },
  { en: 'Cambodian', th: 'กัมพูชา' },
  { en: 'Other', th: 'อื่น ๆ' },
];
export const CREATIVE_FOCUS = [
  { en: 'UGC', th: 'UGC' },
  { en: 'Short-form video', th: 'วิดีโอสั้น' },
  { en: 'Photography', th: 'ถ่ายภาพ' },
  { en: 'Design', th: 'ออกแบบ' },
  { en: 'Copywriting', th: 'เขียนคอนเทนต์' },
  { en: 'Editing', th: 'ตัดต่อ' },
];
export const EXPERIENCE_LEVELS = [
  { en: 'Beginner (just starting)', th: 'มือใหม่ (เพิ่งเริ่ม)' },
  { en: 'Intermediate (posting sometimes)', th: 'ปานกลาง (โพสต์บ้างเป็นครั้งคราว)' },
  { en: 'Active creator (consistent)', th: 'ครีเอเตอร์ตัวจริง (โพสต์สม่ำเสมอ)' },
];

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
  nickname?: string;
  studyYear?: string;
  nationality?: string;
  phoneNumber?: string;
  lineId?: string;
  creativeFocus?: string;
  experienceLevel?: string;
  hoursAvailable?: number;
  portfolioLinks?: string;
  contribution?: string;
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
    nickname: row.nickname ?? undefined,
    studyYear: row.study_year ?? undefined,
    nationality: row.nationality ?? undefined,
    phoneNumber: row.phone_number ?? undefined,
    lineId: row.line_id ?? undefined,
    creativeFocus: row.creative_focus ?? undefined,
    experienceLevel: row.experience_level ?? undefined,
    hoursAvailable: row.hours_available ?? undefined,
    portfolioLinks: row.portfolio_links ?? undefined,
    contribution: row.contribution ?? undefined,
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
  nickname?: string | null;
  study_year?: string | null;
  nationality?: string | null;
  phone_number?: string | null;
  line_id?: string | null;
  creative_focus?: string | null;
  experience_level?: string | null;
  hours_available?: number | null;
  portfolio_links?: string | null;
  contribution?: string | null;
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
