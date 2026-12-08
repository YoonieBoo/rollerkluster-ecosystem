'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { SocialConnectionsCard } from '@/components/social-connections-card';
import { Sidebar } from '@/components/sidebar';
import { useApp } from '@/lib/app-context';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ArrowLeft, Briefcase, Camera, CheckCircle2, CircleDashed, MapPin, MoreHorizontal, Pencil, Users, XCircle } from 'lucide-react';
import { initials, statusTone } from '@/lib/platform-utils';
import { cn } from '@/lib/utils';
import { getMonthYear } from '@/lib/creator-performance';
import type { Creator, CreatorEvaluation } from '@/lib/mock-data';
import { RankBadge } from '@/components/rank-badge';
import { getCreatorMonthlyPerformance } from '@/lib/creator-performance-source';
import { useUiStore } from '@/lib/ui-store';
import { buildCurrentCreator } from '@/lib/current-creator';
import { supabase } from '@/lib/supabase-client';
import { useCategoryLabel, useStatusText, useT } from '@/lib/language-context';
import { useBrandT } from '@/lib/translations-brand';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function CreatorProfile() {
  const { creators, engagements, campaigns, submissions, createEngagement } = useApp();
  const bt = useBrandT();
  const [inviteCampaignId, setInviteCampaignId] = useState('');
  const [inviteMessage, setInviteMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [inviting, setInviting] = useState(false);
  const { activeRole, creatorAvatarUrl, creatorInvitationStatus, creatorProfile, saveCreatorAvatar, sessionEmail, sessionUser } = useUiStore();
  const params = useParams();
  const creatorId = params.id as string;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarError, setAvatarError] = useState('');
  const t = useT();
  const categoryLabel = useCategoryLabel();

  const demoCreator = creators.find(c => c.id === 'creator-1') ?? creators.find(c => c.approvalStatus === 'approved') ?? creators[0];
  const storedCreator = creators.find(c => c.id === creatorId);
  const creator = activeRole === 'creator' && creatorProfile && creatorId === creatorProfile.userId
    ? buildCurrentCreator({ demoCreator, creatorProfile, sessionUser, sessionEmail, avatarUrl: creatorAvatarUrl })
    : storedCreator;
  const resolvedCreatorId = creator?.id ?? creatorId;
  const creatorEngagements = engagements.filter(e => e.creatorId === resolvedCreatorId);
  const { month, year } = getMonthYear();
  const totalFollowers = useMemo(
    () => creator?.platforms.reduce((sum, platform) => sum + platform.followers, 0) ?? 0,
    [creator],
  );
  const rankState = creator ? getCreatorMonthlyPerformance(creator, submissions, campaigns, month, year) : undefined;
  const displayRank = activeRole === 'creator' && creatorProfile ? creatorProfile.creatorRank : rankState?.currentRank ?? 'Bronze I';
  const primaryPlatform = creator?.platforms[0];
  const creatorTitle = t.campusCreator(displayRank);
  const profileTags = [
    ...(creator?.contentCategories ?? []),
    ...(creator?.isScholarshipStudent ? [t.scholarshipStudent] : []),
  ].filter(Boolean);
  const acceptedCampusInvitation = creator?.id === 'creator-1' && creatorInvitationStatus === 'accepted';
  const canEditOwnProfile = activeRole === 'creator' && creatorProfile && creator?.id === creatorProfile.userId;

  const isOwnProfile = activeRole === 'creator' && creatorProfile && creator?.id === creatorProfile.userId;
  const profileSubmitted = isOwnProfile ? (creatorProfile?.onboardingCompleted ?? false) : (creator?.approvalStatus !== 'pending');
  const verificationStatus = isOwnProfile ? (creatorProfile?.verificationStatus ?? 'pending_review') : (creator?.verified ? 'verified' : 'pending_review');
  const hasCategories = (creator?.contentCategories?.length ?? 0) > 0;
  const bestMatchScore = creatorEngagements.length > 0
    ? Math.max(...creatorEngagements.map(e => ('matchScore' in e ? (e as { matchScore?: number }).matchScore ?? 0 : 0)))
    : null;

  // Compute suitability from real profile fields when no campaign matchScore exists
  const followerCount = isOwnProfile
    ? (creatorProfile?.followerCount ?? totalFollowers)
    : totalFollowers;
  const engagementRate = isOwnProfile
    ? (creatorProfile?.engagementRate ?? creator?.engagementRate ?? 0)
    : (creator?.engagementRate ?? 0);
  const computedSuitabilityScore = (() => {
    let score = 0;
    // Verification status: up to 35 pts
    if (verificationStatus === 'verified') score += 35;
    else if (profileSubmitted) score += 15;
    // Follower count: up to 30 pts
    if (followerCount >= 50000) score += 30;
    else if (followerCount >= 10000) score += 22;
    else if (followerCount >= 5000) score += 18;
    else if (followerCount >= 1000) score += 12;
    else if (followerCount >= 500) score += 8;
    else score += 3;
    // Engagement rate: up to 20 pts
    if (engagementRate >= 6) score += 20;
    else if (engagementRate >= 4) score += 15;
    else if (engagementRate >= 2) score += 10;
    else if (engagementRate >= 1) score += 6;
    else score += 2;
    // Has content categories: 15 pts
    if (hasCategories) score += 15;
    return Math.min(score, 100);
  })();
  const suitabilityScore = bestMatchScore !== null ? bestMatchScore : computedSuitabilityScore;

  const invitableCampaigns = campaigns
    .filter(campaign => campaign.status === 'open' || campaign.status === 'in_progress')
    .filter(campaign => !creatorEngagements.some(engagement => engagement.campaignId === campaign.id && engagement.status !== 'declined'));
  const sendInvite = async () => {
    if (!creator || !inviteCampaignId) return;
    setInviteMessage(null);
    setInviting(true);
    try {
      await createEngagement(inviteCampaignId, creator.id, suitabilityScore);
      setInviteCampaignId('');
      setInviteMessage({ tone: 'success', text: bt.invitedOk });
    } catch (error) {
      setInviteMessage({ tone: 'error', text: error instanceof Error ? error.message : bt.errCouldNotInvite });
    } finally {
      setInviting(false);
    }
  };

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    setAvatarError('');
    try {
      await saveCreatorAvatar(file);
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : 'Could not upload profile photo.');
    }
  };

  if (!creator) {
    return (
      <div className="flex h-screen ecosystem-shell">
        <Sidebar />
        <main className="flex-1 overflow-auto">
          <div className="p-8 text-center text-muted-foreground">{t.creatorNotFound}</div>
      </main>
    </div>
    );
  }

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap">
          {activeRole === 'admin' && (
            <Link href="/creators" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
              <ArrowLeft className="size-4" />
              {t.backToDiscovery}
            </Link>
          )}

          <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="space-y-5">
              <section className="panel overflow-hidden">
                <div className="relative bg-muted">
                  <div className="aspect-[4/5] w-full bg-[linear-gradient(145deg,#f7ecfb,#f8fafc)]">
                    {creator.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={creator.avatar} alt={creator.name} className="size-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <div className="flex size-28 items-center justify-center rounded-full bg-primary text-4xl font-semibold text-white shadow-sm">
                          {initials(creator.name)}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="absolute bottom-4 left-4">
                    <RankBadge rank={displayRank} className="bg-white/95" />
                  </div>
                  {canEditOwnProfile && (
                    <div className="absolute bottom-4 right-4">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp"
                        className="hidden"
                        onChange={(event) => void uploadAvatar(event.target.files?.[0])}
                      />
                      <Button type="button" size="sm" className="h-9 bg-white text-foreground hover:bg-white/90" onClick={() => fileInputRef.current?.click()}>
                        <Camera className="size-4" />
                        {t.editPhoto}
                      </Button>
                    </div>
                  )}
                </div>
                <div className="space-y-5 p-5">
                  {avatarError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{avatarError}</p>}
                  <ProfileInfo
                    icon={<MapPin className="size-4" />}
                    label={t.university}
                    value={[creator.faculty, creator.university].filter(Boolean).join(' · ') || t.notSet}
                  />
                  <ProfileInfo icon={<Users className="size-4" />} label={t.followers} value={totalFollowers.toLocaleString()} />

                  <div className="rounded-[10px] border border-border bg-white p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">{t.socialPlatforms}</p>
                    <ul className="mt-3 space-y-2">
                      {creator.platforms.map((platform, index) => (
                        <li key={`${platform.name}-${platform.handle}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate">
                            <span className="font-semibold">{platform.name}</span>{' '}
                            {platform.url ? (
                              <a href={platform.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{platform.handle}</a>
                            ) : (
                              <span className="text-muted-foreground">{platform.handle}</span>
                            )}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">{platform.followers.toLocaleString()}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-[10px] border border-border bg-white p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">{t.creatorReadiness}</p>
                    <div className="mt-3 space-y-2">
                      <ReadinessRow done={profileSubmitted} label={t.profileSubmitted} />
                      <ReadinessRow
                        done={verificationStatus === 'verified'}
                        pending={verificationStatus === 'pending_review'}
                        label={verificationStatus === 'verified' ? t.verified : verificationStatus === 'pending_review' ? t.verificationPending : t.verificationRejected}
                      />
                      <ReadinessRow done={hasCategories} label={t.categoriesSet} />
                    </div>
                  </div>

                </div>
              </section>
            </aside>

            <section className="space-y-5">
              <section className={cn('panel p-6', activeRole === 'creator' && 'relative pr-16')}>
                {activeRole === 'creator' && (
                  <div className="absolute right-5 top-5">
                    <Button asChild variant="outline" size="icon" className="size-10 shrink-0 border-border bg-white">
                      <Link href="/account?mode=edit" aria-label={t.editProfile} title={t.editProfile}>
                        <Pencil className="size-4" />
                      </Link>
                    </Button>
                  </div>
                )}
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 lg:max-w-[560px]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h1 className="page-title truncate">{creator.name}</h1>
                        {creator.verified && <CheckCircle2 className="size-5 shrink-0 text-primary" />}
                      </div>
                      {activeRole === 'admin' && <ProfileActionsMenu activeRole={activeRole} visibility="mobile" />}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-primary">{creatorTitle}</p>
                    <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground">{creator.bio}</p>
                    {profileTags.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {profileTags.map(tag => <Badge key={tag} variant="secondary" className="rounded-full">{categoryLabel(tag)}</Badge>)}
                      </div>
                    )}
                  </div>
                  {activeRole === 'admin' && (
                    <div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                      <Select value={inviteCampaignId} onValueChange={setInviteCampaignId}>
                        <SelectTrigger className="h-10 w-full bg-white sm:w-[220px]">
                          <SelectValue placeholder={invitableCampaigns.length ? bt.chooseCampaign : bt.noAvailableCampaigns} />
                        </SelectTrigger>
                        <SelectContent>
                          {invitableCampaigns.map(campaign => <SelectItem key={campaign.id} value={campaign.id}>{campaign.title}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button className="h-10 shrink-0 whitespace-nowrap bg-primary text-white" disabled={!inviteCampaignId || inviting} onClick={() => void sendInvite()}>
                        <Briefcase className="size-4" />
                        {bt.inviteToCampaign}
                      </Button>
                      <ProfileActionsMenu activeRole={activeRole} visibility="desktop" />
                    </div>
                  )}
                </div>

                {inviteMessage && (
                  <p className={cn('mt-4 rounded-lg border px-3 py-2 text-sm font-medium', inviteMessage.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-primary/20 bg-primary/10 text-primary')}>
                    {inviteMessage.text}
                  </p>
                )}
              </section>

              {isOwnProfile && sessionUser && <ConnectLineSection userId={sessionUser.id} />}
              {isOwnProfile && sessionUser && (
                <Suspense fallback={null}>
                  <SocialConnectionsCard />
                </Suspense>
              )}

              <section className="panel overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="section-heading">{t.campaignActivity}</h2>
                  <p className="section-subtitle">{t.campaignActivitySub}</p>
                </div>
                <CampaignActivityList
                  acceptedCampusInvitation={acceptedCampusInvitation}
                  creatorEngagements={creatorEngagements}
                  campaigns={campaigns}
                />
              </section>

              <section className="panel overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="section-heading">{t.feedbackHighlights}</h2>
                  <p className="section-subtitle">{t.feedbackHighlightsSub}</p>
                </div>
                <ReviewList creator={creator} />
              </section>

              <section className="panel overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="section-heading">{t.campaignSuitability}</h2>
                  <p className="section-subtitle">{t.campaignSuitabilitySub}</p>
                </div>
                <div className="p-5">
                  <div className="flex items-end gap-3">
                    <p className="text-4xl font-semibold tracking-tight">{suitabilityScore}%</p>
                    <p className="mb-1 text-sm text-muted-foreground">
                      {bestMatchScore !== null ? t.fromAiMatch : verificationStatus === 'verified' ? t.basedOnVerified : profileSubmitted ? t.basedOnPending : t.basedOnNotSubmitted}
                    </p>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn('h-full rounded-full transition-all', suitabilityScore >= 75 ? 'bg-primary' : suitabilityScore >= 50 ? 'bg-amber-400' : 'bg-rose-400')}
                      style={{ width: `${suitabilityScore}%` }}
                    />
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    <SuitabilityFactor label={t.rank} value={displayRank} met />
                    <SuitabilityFactor label={t.verification} value={verificationStatus === 'verified' ? t.verified : t.pending} met={verificationStatus === 'verified'} />
                    <SuitabilityFactor label={t.categories} value={t.categoriesCount(creator.contentCategories?.length ?? 0)} met={hasCategories} />
                  </div>
                </div>
              </section>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

function ReadinessRow({ done, pending = false, label }: { done: boolean; pending?: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      {done
        ? <CheckCircle2 className="size-4 shrink-0 text-primary" />
        : pending
          ? <CircleDashed className="size-4 shrink-0 text-amber-400" />
          : <XCircle className="size-4 shrink-0 text-rose-400" />}
      <span className="text-sm font-medium text-foreground">{label}</span>
    </div>
  );
}

function generateLineLinkCode() {
  // Short, easy to type back into a LINE chat by hand.
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function ConnectLineSection({ userId }: { userId: string }) {
  const t = useT();
  const [status, setStatus] = useState<'loading' | 'connected' | 'code' | 'none'>('loading');
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const addFriendUrl = process.env.NEXT_PUBLIC_LINE_OA_ADD_FRIEND_URL;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase) return;
      const { data } = await supabase
        .from('creator_profiles')
        .select('line_user_id, line_link_code')
        .eq('user_id', userId)
        .maybeSingle();
      if (cancelled) return;
      if (data?.line_user_id) {
        setStatus('connected');
      } else if (data?.line_link_code) {
        setLinkCode(data.line_link_code);
        setStatus('code');
      } else {
        setStatus('none');
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const generateCode = async () => {
    if (!supabase) return;
    setError('');
    setGenerating(true);
    try {
      const code = generateLineLinkCode();
      const { error: updateError } = await supabase
        .from('creator_profiles')
        .update({ line_link_code: code })
        .eq('user_id', userId);
      if (updateError) throw updateError;
      setLinkCode(code);
      setStatus('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a LINE code.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section id="line" className="panel scroll-mt-6 overflow-hidden">
      <div className="border-b border-border px-5 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="section-heading">{t.lineTitle}</h2>
            <p className="section-subtitle">{t.lineSub}</p>
          </div>
          {status === 'connected' && (
            <Badge className="shrink-0 rounded-full bg-primary/10 text-primary hover:bg-blue-50">{t.lineConnected}</Badge>
          )}
        </div>
      </div>
      <div className="p-5">
        {status === 'loading' && <p className="text-sm text-muted-foreground">{t.lineChecking}</p>}

        {status === 'none' && (
          <Button className="bg-primary text-white" disabled={generating} onClick={() => void generateCode()}>
            {generating ? t.lineGenerating : t.lineGetCode}
          </Button>
        )}

        {status === 'code' && linkCode && (
          <div className="space-y-3">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
              <li>
                {addFriendUrl ? (
                  <a href={addFriendUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                    {t.lineAddUs}
                  </a>
                ) : (
                  <span>{t.lineAddUsFallback}</span>
                )}
              </li>
              <li>{t.lineSendCode}</li>
            </ol>
            <p className="w-fit rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-lg font-bold tracking-widest text-primary">
              {linkCode}
            </p>
            <p className="text-xs text-muted-foreground">{t.lineAutoConnect}</p>
          </div>
        )}

        {status === 'connected' && (
          <p className="text-sm text-muted-foreground">{t.lineConnectedSub}</p>
        )}

        {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      </div>
    </section>
  );
}

function SuitabilityFactor({ label, value, met }: { label: string; value: string; met: boolean }) {
  return (
    <div className={cn('rounded-[10px] border p-3', met ? 'border-primary/20 bg-primary/5' : 'border-border bg-muted/30')}>
      <p className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-sm font-semibold', met ? 'text-primary' : 'text-muted-foreground')}>{value}</p>
    </div>
  );
}

function ProfileInfo({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex gap-3 rounded-[10px] border border-border bg-white p-3">
      <div className="mt-0.5 text-primary">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
        <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
      </div>
    </div>
  );
}

function ProfileActionsMenu({ activeRole, visibility }: { activeRole: 'admin' | 'creator'; visibility: 'mobile' | 'desktop' }) {
  const bt = useBrandT();
  const brandActions = [
    { href: '/creators', label: bt.compareCreators },
    { href: '/campaigns', label: bt.viewCampaigns },
  ];
  const actions = activeRole === 'creator' ? [] : brandActions;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={cn(
            'size-10 shrink-0 border-border bg-white',
            visibility === 'mobile' && 'lg:hidden',
            visibility === 'desktop' && 'hidden lg:inline-flex',
          )}
        >
          <MoreHorizontal className="size-4" />
          <span className="sr-only">{bt.profileActions}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {actions.map(action => (
          <DropdownMenuItem key={action.label} asChild>
            <Link href={action.href}>{action.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CampaignActivityList({
  acceptedCampusInvitation,
  creatorEngagements,
  campaigns,
}: {
  acceptedCampusInvitation: boolean;
  creatorEngagements: { id: string; campaignId: string; status: string }[];
  campaigns: { id: string; title: string; brand: string }[];
}) {
  const t = useT();
  const statusText = useStatusText();
  if (creatorEngagements.length === 0 && !acceptedCampusInvitation) {
    return <div className="p-5 text-sm text-muted-foreground">{t.noCampaignActivity}</div>;
  }

  return (
    <div className="divide-y divide-border">
      {acceptedCampusInvitation && (
        <div className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="text-sm font-semibold">AU Creator Campus Program 2026</p>
            <p className="text-xs text-muted-foreground">Assumption University Student Affairs Office · Campus creator campaign</p>
          </div>
          <Badge variant="outline" className="w-fit rounded-full border-primary/20 bg-primary/10 text-primary">Accepted</Badge>
        </div>
      )}
      {creatorEngagements.map(engagement => {
        const campaign = campaigns.find(item => item.id === engagement.campaignId);
        return (
          <Link key={engagement.id} href={`/campaigns/${campaign?.id}`} className="grid gap-3 px-5 py-4 transition hover:bg-muted/35 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="text-sm font-semibold">{campaign?.title ?? 'Campaign'}</p>
              <p className="text-xs text-muted-foreground">{campaign?.brand ?? 'Brand'}</p>
            </div>
            <Badge variant="outline" className={cn('w-fit rounded-full', statusTone(engagement.status))}>{statusText(engagement.status)}</Badge>
          </Link>
        );
      })}
    </div>
  );
}

function ReviewList({ creator }: { creator: Creator }) {
  const t = useT();
  if (creator.evaluations.length === 0) {
    return <div className="p-5 text-sm text-muted-foreground">{t.noEvaluations}</div>;
  }

  return (
    <div className="divide-y divide-border">
      {creator.evaluations.map((evaluation: CreatorEvaluation) => (
        <div key={evaluation.id} className="p-5">
          <div className="mb-3 flex items-start justify-between">
            <div>
              <p className="text-sm font-semibold">{t.engagementEvaluation}</p>
              <p className="text-xs text-muted-foreground">{new Date(evaluation.evaluatedAt).toLocaleDateString()} · {evaluation.evaluatedBy}</p>
            </div>
            <Badge variant="secondary" className="rounded-full">{t.managerRated}</Badge>
          </div>
          <div className="grid gap-2 md:grid-cols-5">
            {[
              [t.evalContent, evaluation.contentQuality],
              [t.evalCommunication, evaluation.communication],
              [t.evalDeadline, evaluation.deadlineCompletion],
              [t.evalProfessionalism, evaluation.professionalism],
              [t.evalCampaignFit, evaluation.campaignFit],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[10px] bg-muted/45 p-3">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
                <p className="mt-1 text-sm font-semibold">{value}/5</p>
              </div>
            ))}
          </div>
          <p className="mt-3 rounded-[10px] border border-border bg-white p-3 text-sm text-muted-foreground">{evaluation.notes}</p>
        </div>
      ))}
    </div>
  );
}
