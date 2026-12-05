import type { User } from '@supabase/supabase-js';
import type { Creator } from './mock-data';
import type { CreatorProfileRecord } from './creator-onboarding';

export function getSessionDisplayName(user: User | null, email: string) {
  const metadataName = user?.user_metadata?.full_name;
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim();
  if (email.includes('@')) return email.split('@')[0];
  return email || 'Creator';
}

export function buildCurrentCreator({
  demoCreator,
  creatorProfile,
  sessionUser,
  sessionEmail,
  avatarUrl,
}: {
  demoCreator?: Creator;
  creatorProfile: CreatorProfileRecord | null;
  sessionUser: User | null;
  sessionEmail: string;
  avatarUrl?: string;
}): Creator | undefined {
  // Only the built-in demo creator may fill gaps. Callers pick the "first
  // approved creator" as a fallback, which with real data is another real
  // person — their bio/categories must never leak into this profile.
  const fallback = demoCreator?.id === 'creator-1' ? demoCreator : undefined;
  if (!creatorProfile) return fallback;

  const name = getSessionDisplayName(sessionUser, sessionEmail);
  const platformName = creatorProfile.platform as Creator['platforms'][number]['name'];
  const engagementRate = creatorProfile.engagementRate ?? fallback?.engagementRate ?? 0;
  const contentCategories = creatorProfile.contentCategories.length > 0
    ? creatorProfile.contentCategories
    : fallback?.contentCategories ?? ['Campus life'];

  return {
    id: creatorProfile.userId,
    name: creatorProfile.creatorName || name,
    bio: creatorProfile.bio || fallback?.bio || 'Campus creator building a verified RollerKluster profile.',
    niche: contentCategories[0] ?? fallback?.niche ?? 'Campus Lifestyle',
    contentCategories,
    isScholarshipStudent: creatorProfile.isScholarshipStudent,
    university: creatorProfile.university,
    faculty: creatorProfile.faculty,
    platforms: [
      {
        name: platformName,
        followers: creatorProfile.followerCount,
        handle: creatorProfile.socialHandle || '@creator',
        username: creatorProfile.socialHandle?.replace(/^@/, ''),
        url: creatorProfile.socialProfileUrl || undefined,
      },
      ...creatorProfile.additionalPlatforms.map(extra => ({
        name: extra.platform as Creator['platforms'][number]['name'],
        followers: extra.followers,
        handle: extra.handle,
        username: extra.handle.replace(/^@/, ''),
        url: extra.url || undefined,
      })),
    ],
    engagementRate,
    verified: creatorProfile.verificationStatus === 'verified',
    approvalStatus: 'approved',
    avatar: avatarUrl || undefined,
    portfolioItems: [],
    trainingCompleted: [],
    engagementHistory: [],
    reputationScore: 0,
    completedEngagements: 0,
    totalEngagements: 0,
    contentQualityScore: 0,
    approvalRate: 0,
    evaluations: [],
    joinedDate: creatorProfile.createdAt ?? new Date().toISOString(),
  };
}
