import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase-client';
import {
  calculateStartingRank,
  normalizeCreatorProfileRow,
  type AdditionalPlatform,
  type CreatorProfileRecord,
  type CreatorProfileRow,
  type OnboardingPlatform,
} from './creator-onboarding';

type ActiveRole = 'admin' | 'creator';
type AuthRole = 'brand' | 'creator';
type CreatorInvitationStatus = 'pending' | 'accepted' | 'declined';

const invitationStorageKey = 'rollerkluster-invitation-status';
const proofBucket = 'creator-social-proof';
const avatarBucket = 'creator-avatars';
const avatarStoragePrefix = 'rollerkluster-creator-avatar';

type SaveCreatorOnboardingInput = {
  platform: OnboardingPlatform;
  socialHandle: string;
  socialProfileUrl: string;
  followerCount: number;
  engagementRate?: number;
  proofFile?: File;
  creatorName?: string;
  university?: string;
  faculty?: string;
  bio?: string;
  contentCategories?: string[];
  isScholarshipStudent?: boolean;
  language?: string;
  province?: string;
  country?: string;
  additionalPlatforms?: AdditionalPlatform[];
  /** Questions merged in from the rollerkluster.com sign-up form. */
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
};

interface UiState {
  sidebarCollapsed: boolean;
  creatorView: 'list' | 'grid';
  activeRole: ActiveRole;
  authHydrated: boolean;
  isAuthenticated: boolean;
  sessionEmail: string;
  sessionUser: User | null;
  creatorProfile: CreatorProfileRecord | null;
  creatorAvatarUrl: string;
  authError: string;
  creatorInvitationStatus: CreatorInvitationStatus;
  toggleSidebar: () => void;
  setCreatorView: (view: 'list' | 'grid') => void;
  setActiveRole: (role: ActiveRole) => void;
  hydrateAuth: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (input: { fullName: string; email: string; password: string; role: ActiveRole; university?: string }) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateAccountName: (name: string) => Promise<void>;
  saveCreatorAvatar: (file: File) => Promise<void>;
  saveCreatorOnboarding: (input: SaveCreatorOnboardingInput) => Promise<void>;
  updateCreatorProfile: (input: Omit<SaveCreatorOnboardingInput, 'proofFile'>) => Promise<void>;
  refreshCreatorProfile: () => Promise<void>;
  setCreatorInvitationStatus: (status: CreatorInvitationStatus) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebarCollapsed: false,
  creatorView: 'list',
  activeRole: 'admin',
  authHydrated: false,
  isAuthenticated: false,
  sessionEmail: '',
  sessionUser: null,
  creatorProfile: null,
  creatorAvatarUrl: '',
  authError: '',
  creatorInvitationStatus: 'pending',
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setCreatorView: (creatorView) => set({ creatorView }),
  setActiveRole: (activeRole) => set({ activeRole }),
  hydrateAuth: async () => {
    if (!supabase) {
      set({
        authHydrated: true,
        isAuthenticated: false,
        authError: 'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      });
      return;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error) {
      set({ authHydrated: true, isAuthenticated: false, authError: error.message });
      return;
    }

    const user = data.session?.user ?? null;
    if (!user) {
      set({
        authHydrated: true,
        isAuthenticated: false,
        sessionEmail: '',
        sessionUser: null,
        creatorProfile: null,
        creatorAvatarUrl: '',
      });
      return;
    }

    const role = await resolveRole(user);
    await upsertPlatformUser(user, role);
    const creatorProfile = role === 'creator' ? await fetchCreatorProfile(user.id) : null;
    syncUserUniversity(user.id, creatorProfile?.university);
    const creatorAvatarUrl = await resolveCreatorAvatar(user);
    set({
      activeRole: role === 'creator' ? 'creator' : 'admin',
      authHydrated: true,
      isAuthenticated: true,
      sessionEmail: user.email ?? '',
      sessionUser: user,
      creatorProfile,
      creatorAvatarUrl,
      authError: '',
      creatorInvitationStatus: readInvitationStatus(),
    });
  },
  signInWithPassword: async (email, password) => {
    if (!supabase) {
      set({ authError: 'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.' });
      return;
    }

    set({ authError: '' });
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      set({ authError: error.message });
      return;
    }

    const user = data.user;
    const role = user ? await resolveRole(user) : 'brand';
    if (user) await upsertPlatformUser(user, role);
    const creatorProfile = user && role === 'creator' ? await fetchCreatorProfile(user.id) : null;
    if (user) syncUserUniversity(user.id, creatorProfile?.university);
    const creatorAvatarUrl = user ? await resolveCreatorAvatar(user) : '';
    set({
      activeRole: role === 'creator' ? 'creator' : 'admin',
      authHydrated: true,
      isAuthenticated: Boolean(user),
      sessionEmail: user?.email ?? '',
      sessionUser: user ?? null,
      creatorProfile,
      creatorAvatarUrl,
      authError: '',
    });
  },
  signUpWithPassword: async ({ fullName, email, password, role, university }) => {
    if (!supabase) {
      set({ authError: 'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.' });
      return false;
    }

    set({ authError: '' });
    const authRole = toAuthRole(role);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: authRole,
          provider: 'email',
          // Brand / campaign manager accounts pick their university at
          // sign-up (same as RollerKluster); the auth trigger copies it to
          // public.users.university.
          ...(university ? { university } : {}),
        },
      },
    });
    if (error) {
      set({ authError: error.message });
      return false;
    }

    if (data.user) {
      await upsertPlatformUser(data.user, authRole);
      const creatorAvatarUrl = data.session ? await resolveCreatorAvatar(data.user) : '';
      set({
        activeRole: role,
        authHydrated: true,
        isAuthenticated: Boolean(data.session),
        sessionEmail: data.user.email ?? email,
        sessionUser: data.session ? data.user : null,
        creatorProfile: null,
        creatorAvatarUrl,
      });
    }
    return true;
  },
  sendPasswordReset: async (email) => {
    if (!supabase) {
      set({ authError: 'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.' });
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    set({ authError: error ? error.message : '' });
  },
  signOut: async () => {
    if (supabase) await supabase.auth.signOut();
    set({
      activeRole: 'admin',
      isAuthenticated: false,
      sessionEmail: '',
      sessionUser: null,
      creatorProfile: null,
      creatorAvatarUrl: '',
      creatorInvitationStatus: 'pending',
    });
  },
  updateAccountName: async (name) => {
    const user = get().sessionUser;
    if (!supabase || !user) throw new Error('You must be signed in before editing your account.');

    const displayName = name.trim();
    if (!displayName) throw new Error('Add your user name.');

    const role = get().activeRole === 'creator' ? 'creator' : 'brand';
    await upsertPlatformUser(user, role, get().creatorProfile?.creatorRank);
    const { error: userNameError } = await supabase
      .from('users')
      .update({ name: displayName, full_name: displayName, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (userNameError) {
      console.error('ACCOUNT NAME SAVE FAILED', userNameError);
      throw new Error(formatSupabaseOnboardingError(userNameError, 'Could not update account name.'));
    }

    const { data, error: authUpdateError } = await supabase.auth.updateUser({
      data: { full_name: displayName, name: displayName },
    });
    if (authUpdateError) {
      console.error('ACCOUNT AUTH NAME SAVE FAILED', authUpdateError);
      throw new Error(authUpdateError.message);
    }

    set({ sessionUser: data.user ?? user });
  },
  saveCreatorAvatar: async (file) => {
    const user = get().sessionUser;
    if (!supabase || !user) throw new Error('You must be signed in before uploading a profile photo.');
    if (!file.type.startsWith('image/')) throw new Error('Upload an image file.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Upload a profile photo under 5MB.');

    const extension = getFileExtension(file);
    const avatarPath = `${user.id}/profile.${extension}`;
    const upload = await supabase.storage.from(avatarBucket).upload(avatarPath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type,
    });
    if (upload.error) {
      console.error('CREATOR AVATAR UPLOAD FAILED', upload.error);
      throw new Error(formatSupabaseOnboardingError(upload.error, 'Could not upload profile photo.', avatarBucket));
    }

    const { data: publicUrlData } = supabase.storage.from(avatarBucket).getPublicUrl(avatarPath);
    const avatarUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

    const { error: userUpdateError } = await supabase
      .from('users')
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (userUpdateError) {
      console.error('CREATOR AVATAR PROFILE SAVE FAILED', userUpdateError);
      throw new Error(formatSupabaseOnboardingError(userUpdateError, 'Could not save profile photo.'));
    }

    const { error: authUpdateError } = await supabase.auth.updateUser({ data: { avatar_url: avatarUrl } });
    if (authUpdateError) {
      console.error('CREATOR AVATAR AUTH METADATA SAVE FAILED', authUpdateError);
    }

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`${avatarStoragePrefix}:${user.id}`, avatarUrl);
    }
    set({ creatorAvatarUrl: avatarUrl });
  },
  saveCreatorOnboarding: async (input) => {
    const user = get().sessionUser;
    if (!supabase || !user) throw new Error('You must be signed in before completing onboarding.');

    let proofPath: string | null = null;
    if (input.proofFile) {
      const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!allowedTypes.includes(input.proofFile.type)) {
        throw new Error('Upload a PNG, JPG, JPEG, or WebP image.');
      }
      if (input.proofFile.size > 5 * 1024 * 1024) {
        throw new Error('Upload a social proof image under 5MB.');
      }

      const safeFileName = input.proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      proofPath = `${user.id}/${Date.now()}-${safeFileName}`;
      const upload = await supabase.storage.from(proofBucket).upload(proofPath, input.proofFile, {
        cacheControl: '3600',
        upsert: false,
      });
      if (upload.error) {
        console.error('CREATOR ONBOARDING PROOF UPLOAD FAILED', upload.error);
        throw new Error(formatSupabaseOnboardingError(upload.error, 'Could not upload social proof image.', proofBucket));
      }
    }

    const creatorRank = calculateStartingRank(input.followerCount);
    const row: CreatorProfileRow = {
      user_id: user.id,
      creator_name: input.creatorName ?? null,
      university: input.university ?? null,
      faculty: input.faculty ?? null,
      bio: input.bio ?? null,
      language: input.language ?? null,
      province: input.province ?? null,
      country: input.country ?? null,
      content_categories: input.contentCategories ?? [],
      is_scholarship_student: input.isScholarshipStudent ?? false,
      platform: input.platform,
      social_handle: input.socialHandle,
      social_profile_url: input.socialProfileUrl,
      follower_count: input.followerCount,
      manual_follower_count: input.followerCount,
      engagement_rate: typeof input.engagementRate === 'number' ? input.engagementRate : null,
      proof_image_url: proofPath,
      verification_status: 'pending_review',
      creator_rank: creatorRank,
      onboarding_completed: true,
    };
    // Only write the extra answers when they were given, so saving from a
    // form that doesn't ask them never clears them.
    const extras: Partial<CreatorProfileRow> = {
      additional_platforms: input.additionalPlatforms,
      nickname: input.nickname,
      study_year: input.studyYear,
      nationality: input.nationality,
      phone_number: input.phoneNumber,
      line_id: input.lineId,
      creative_focus: input.creativeFocus,
      experience_level: input.experienceLevel,
      hours_available: input.hoursAvailable,
      portfolio_links: input.portfolioLinks,
      contribution: input.contribution,
    };
    for (const [key, value] of Object.entries(extras)) {
      if (value !== undefined) (row as Record<string, unknown>)[key] = value === '' ? null : value;
    }

    const { data, error } = await supabase
      .from('creator_profiles')
      .upsert(row, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) {
      console.error('CREATOR ONBOARDING SAVE FAILED', error);
      throw new Error(formatSupabaseOnboardingError(error, 'Could not save creator onboarding.'));
    }

    try {
      await upsertPlatformUser(user, 'creator', creatorRank, input.university);
    } catch (error) {
      console.error('CREATOR ONBOARDING USER RANK UPDATE FAILED', error);
    }
    set({
      creatorProfile: normalizeCreatorProfileRow(data as CreatorProfileRow),
      activeRole: 'creator',
    });
  },
  updateCreatorProfile: async (input) => {
    const user = get().sessionUser;
    const existingProfile = get().creatorProfile;
    if (!supabase || !user || !existingProfile) throw new Error('You must be signed in before editing your profile.');

    // The follower-based rank is only a starting point at onboarding; after
    // that the rank is earned through campaign activity, so editing the
    // profile must never reset it.
    const creatorRank = existingProfile.creatorRank;
    // Changing the social account (or its follower count) invalidates an
    // earlier verification — it has to be checked again.
    const socialAccountChanged =
      input.platform !== existingProfile.platform ||
      input.socialHandle.trim().replace(/^@/, '').toLowerCase() !== existingProfile.socialHandle.trim().replace(/^@/, '').toLowerCase() ||
      input.followerCount !== existingProfile.followerCount;
    const verificationStatus = socialAccountChanged && existingProfile.verificationStatus === 'verified'
      ? 'pending_review'
      : existingProfile.verificationStatus;
    const creatorName = input.creatorName?.trim() || existingProfile.creatorName || user.email || 'Creator';
    const row: CreatorProfileRow = {
      user_id: user.id,
      creator_name: creatorName,
      university: input.university ?? existingProfile.university ?? null,
      faculty: input.faculty ?? existingProfile.faculty ?? null,
      bio: input.bio ?? existingProfile.bio ?? null,
      language: input.language ?? existingProfile.language ?? null,
      province: input.province ?? existingProfile.province ?? null,
      country: input.country ?? existingProfile.country ?? null,
      content_categories: input.contentCategories ?? existingProfile.contentCategories,
      is_scholarship_student: input.isScholarshipStudent ?? existingProfile.isScholarshipStudent,
      platform: input.platform,
      social_handle: input.socialHandle,
      social_profile_url: input.socialProfileUrl,
      follower_count: input.followerCount,
      manual_follower_count: input.followerCount,
      engagement_rate: typeof input.engagementRate === 'number' ? input.engagementRate : existingProfile.engagementRate ?? null,
      proof_image_url: existingProfile.proofImageUrl ?? null,
      verification_status: verificationStatus,
      creator_rank: creatorRank,
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    };
    const editExtras: Partial<CreatorProfileRow> = {
      nickname: input.nickname,
      study_year: input.studyYear,
      nationality: input.nationality,
      phone_number: input.phoneNumber,
      line_id: input.lineId,
      creative_focus: input.creativeFocus,
      experience_level: input.experienceLevel,
      hours_available: input.hoursAvailable,
      portfolio_links: input.portfolioLinks,
      contribution: input.contribution,
    };
    for (const [key, value] of Object.entries(editExtras)) {
      if (value !== undefined) (row as Record<string, unknown>)[key] = value === '' ? null : value;
    }

    const { data, error } = await supabase
      .from('creator_profiles')
      .upsert(row, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) {
      console.error('CREATOR PROFILE UPDATE FAILED', error);
      throw new Error(formatSupabaseOnboardingError(error, 'Could not update creator profile.'));
    }

    // Saved separately so the rest of the profile still saves if the
    // additional_platforms column has not been migrated yet.
    let savedRow = data as CreatorProfileRow;
    if (input.additionalPlatforms) {
      const { data: platformsData, error: platformsError } = await supabase
        .from('creator_profiles')
        .update({ additional_platforms: input.additionalPlatforms })
        .eq('user_id', user.id)
        .select('*')
        .single();
      if (platformsError) {
        console.error('CREATOR ADDITIONAL PLATFORMS UPDATE FAILED', platformsError);
        set({ creatorProfile: normalizeCreatorProfileRow(savedRow) });
        throw new Error('Profile saved, but extra social platforms could not be saved yet. Please contact the campaign team.');
      }
      savedRow = platformsData as CreatorProfileRow;
    }

    try {
      await upsertPlatformUser(user, 'creator', creatorRank, savedRow.university ?? undefined);
      const { error: userNameError } = await supabase
        .from('users')
        .update({ name: creatorName, full_name: creatorName, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (userNameError) throw userNameError;
    } catch (error) {
      console.error('CREATOR PROFILE USER UPDATE FAILED', error);
    }

    const { data: authUpdateData, error: authUpdateError } = await supabase.auth.updateUser({
      data: { full_name: creatorName, name: creatorName },
    });
    if (authUpdateError) {
      console.error('CREATOR PROFILE AUTH NAME UPDATE FAILED', authUpdateError);
    }

    set({
      creatorProfile: normalizeCreatorProfileRow(savedRow),
      sessionUser: authUpdateData.user ?? user,
    });
  },
  refreshCreatorProfile: async () => {
    const user = get().sessionUser;
    if (!user) return;
    const creatorProfile = await fetchCreatorProfile(user.id);
    set({ creatorProfile });
  },
  setCreatorInvitationStatus: (creatorInvitationStatus) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(invitationStorageKey, creatorInvitationStatus);
    }
    set({ creatorInvitationStatus });
  },
}));

async function resolveRole(user: User): Promise<AuthRole> {
  if (!supabase) return 'brand';
  const { data } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
  const storedRole = normalizeAuthRole(data?.role);
  if (storedRole) return storedRole;

  const metadata = user.user_metadata as Record<string, unknown>;
  const metadataRole = normalizeAuthRole(metadata.role);
  if (metadataRole) return metadataRole;

  const { data: creatorProfile } = await supabase
    .from('creator_profiles')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (creatorProfile?.user_id) return 'creator';

  return 'brand';
}

// A creator's university lives on their profile; the account row
// (public.users.university) is kept the same so both apps always agree.
function syncUserUniversity(userId: string, university: string | undefined | null) {
  if (!supabase || !university) return;
  void supabase
    .from('users')
    .update({ university })
    .eq('id', userId)
    .then(({ error }) => {
      if (error) console.error('USER UNIVERSITY SYNC FAILED', error);
    });
}

async function upsertPlatformUser(user: User, role: AuthRole, creatorRank?: string, university?: string) {
  if (!supabase) return;
  const metadata = user.user_metadata as Record<string, unknown>;
  const metadataAvatar =
    typeof metadata.avatar_url === 'string'
      ? metadata.avatar_url
      : typeof metadata.picture === 'string'
        ? metadata.picture
        : null;
  const existingAvatar = await fetchPlatformUserAvatar(user.id);
  const row: {
    id: string;
    name: string;
    email: string | undefined;
    full_name: unknown;
    avatar_url: string | null;
    role: AuthRole;
    provider: unknown;
    updated_at: string;
    creator_rank: string;
    university?: string;
  } = {
    id: user.id,
    name: typeof metadata.full_name === 'string' ? metadata.full_name : typeof metadata.name === 'string' ? metadata.name : user.email ?? 'User',
    email: user.email,
    full_name: typeof metadata.full_name === 'string' ? metadata.full_name : typeof metadata.name === 'string' ? metadata.name : user.email,
    avatar_url: metadataAvatar ?? (existingAvatar || null),
    role,
    provider: user.app_metadata.provider ?? 'email',
    updated_at: new Date().toISOString(),
    creator_rank: creatorRank ?? 'Bronze I',
    ...(university ? { university } : {}),
  };
  await supabase.from('users').upsert(row, { onConflict: 'id' });
}

function normalizeAuthRole(role: unknown): AuthRole | null {
  if (role === 'creator') return 'creator';
  if (role === 'brand' || role === 'admin') return 'brand';
  return null;
}

async function fetchCreatorProfile(userId: string) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('creator_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.error('CREATOR PROFILE LOAD FAILED', error);
    return null;
  }
  return data ? normalizeCreatorProfileRow(data as CreatorProfileRow) : null;
}

async function resolveCreatorAvatar(user: User) {
  const metadata = user.user_metadata as Record<string, unknown>;
  const metadataAvatar =
    typeof metadata.avatar_url === 'string'
      ? metadata.avatar_url
      : typeof metadata.picture === 'string'
        ? metadata.picture
        : '';
  const storedAvatar = await fetchPlatformUserAvatar(user.id);
  return storedAvatar || metadataAvatar || readCreatorAvatar(user.id);
}

async function fetchPlatformUserAvatar(userId: string) {
  if (!supabase) return '';
  const { data, error } = await supabase.from('users').select('avatar_url').eq('id', userId).maybeSingle();
  if (error) return '';
  return typeof data?.avatar_url === 'string' ? data.avatar_url : '';
}

function getFileExtension(file: File) {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && ['png', 'jpeg', 'jpg', 'webp', 'gif'].includes(fromName)) {
    return fromName === 'jpg' ? 'jpeg' : fromName;
  }
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/gif') return 'gif';
  return 'jpeg';
}

function formatSupabaseOnboardingError(error: unknown, fallback: string, storageBucket?: string) {
  const details = error as { code?: string; message?: string; statusCode?: string | number };
  const message = details.message ?? fallback;
  const code = details.code ?? details.statusCode;
  const normalizedMessage = message.toLowerCase();

  if (code === '42P01' || normalizedMessage.includes('could not find the table')) {
    return 'Creator onboarding table is missing. Run the creator_profiles Supabase migration, then try again.';
  }
  if (code === 'PGRST204' || normalizedMessage.includes('schema cache') || normalizedMessage.includes('column')) {
    return 'Creator onboarding fields are missing in Supabase. Run the latest creator_profiles migration, then try again.';
  }
  if (code === '42501' || normalizedMessage.includes('row-level security')) {
    return 'Creator onboarding could not be saved because Supabase row-level security blocked the request. Check creator_profiles RLS policies.';
  }
  if (normalizedMessage.includes('bucket') || normalizedMessage.includes('storage')) {
    if (storageBucket === avatarBucket) {
      return 'Profile photo upload failed. Confirm the creator-avatars storage bucket exists and its policies are enabled.';
    }
    return 'Social proof upload failed. Confirm the creator-social-proof storage bucket exists and its policies are enabled.';
  }
  return message || fallback;
}

function toAuthRole(activeRole: ActiveRole): AuthRole {
  return activeRole === 'creator' ? 'creator' : 'brand';
}

function readInvitationStatus(): CreatorInvitationStatus {
  if (typeof window === 'undefined') return 'pending';
  const stored = window.localStorage.getItem(invitationStorageKey);
  if (stored === 'accepted' || stored === 'declined') return stored;
  return 'pending';
}

function readCreatorAvatar(userId: string) {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(`${avatarStoragePrefix}:${userId}`) ?? '';
}
