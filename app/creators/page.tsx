'use client';

import { useMemo, useState } from 'react';
import { Sidebar } from '@/components/sidebar';
import { useApp } from '@/lib/app-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2, DollarSign, ExternalLink, Facebook, Flag, GraduationCap, Grid2X2, Handshake, Linkedin, List, Loader2, Search, ShieldCheck, Sparkles, TrendingUp, Twitch, Twitter, Users, X } from 'lucide-react';
import { useBrandT } from '@/lib/translations-brand';
import { useCategoryLabel, useLanguage } from '@/lib/language-context';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/lib/ui-store';
import { RankBadgeIcon } from '@/components/rank-badge';
import type { Campaign, Creator, Engagement, Submission } from '@/lib/mock-data';
import { getMonthYear, isSubmissionApproved } from '@/lib/creator-performance';
import { getCreatorMonthlyPerformance, getCreatorMonthlySubmissionsForDisplay } from '@/lib/creator-performance-source';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase-client';

const rankStyles: Record<string, string> = {
  TopPerformer: 'bg-amber-50 text-amber-800 border-amber-200',
  Gold: 'bg-amber-50 text-amber-800 border-amber-200',
  Platinum: 'bg-blue-50 text-blue-800 border-blue-200',
  Silver2: 'bg-slate-100 text-slate-700 border-slate-200',
  Silver1: 'bg-slate-50 text-slate-700 border-slate-200',
  Bronze3: 'bg-orange-50 text-orange-800 border-orange-200',
  Bronze2: 'bg-orange-50 text-orange-700 border-orange-200',
  Bronze1: 'bg-orange-50 text-orange-700 border-orange-200',
};

function rankLabel(rank?: string) {
  if (!rank) return 'Bronze I';
  if (rank === 'TopPerformer') return 'Platinum';
  if (rank === 'Gold') return 'Gold I';
  if (rank === 'Silver2') return 'Silver II';
  if (rank === 'Silver1') return 'Silver I';
  if (rank === 'Bronze3') return 'Bronze III';
  if (rank === 'Bronze2') return 'Bronze II';
  if (rank === 'Bronze1') return 'Bronze I';
  return rank;
}

function rankStyle(rank?: string) {
  const label = rankLabel(rank);
  if (label === 'Platinum') return rankStyles.Platinum;
  if (label.startsWith('Gold')) return rankStyles.Gold;
  if (label.startsWith('Silver')) return rankStyles.Silver2;
  return rankStyles.Bronze1;
}

function initials(name: string) {
  return name.split(' ').map(part => part[0]).join('').slice(0, 2);
}

function formatFollowers(value: number) {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${Math.round(value / 1000)}K`;
  return value.toLocaleString();
}

function getBrandFirstName(value?: unknown) {
  const fallback = 'there';
  if (typeof value !== 'string') return fallback;
  const clean = value.trim();
  if (!clean) return fallback;
  const name = clean.includes('@') ? clean.split('@')[0] : clean;
  return name.split(/\s+/)[0] || fallback;
}

type AiCreatorMatch = {
  creatorId: string;
  score: number;
  reasons: string[];
};

export default function CreatorDiscovery() {
  const bt = useBrandT();
  const { lang } = useLanguage();
  const categoryLabel = useCategoryLabel();
  const { creators, campaigns, engagements, submissions, createEngagement } = useApp();
  const { creatorView, setCreatorView, sessionEmail, sessionUser } = useUiStore();
  const [selectedNiches, setSelectedNiches] = useState<Set<string>>(new Set());
  const [matchedCreators, setMatchedCreators] = useState<string[]>([]);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string | null>(null);
  const [matchPrompt, setMatchPrompt] = useState('');
  const [aiMatches, setAiMatches] = useState<AiCreatorMatch[]>([]);
  const [aiMatching, setAiMatching] = useState(false);
  const [aiMatchError, setAiMatchError] = useState('');
  const [aiNoMatchMessage, setAiNoMatchMessage] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [invitingCreatorId, setInvitingCreatorId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState('');
  const [searchMode, setSearchMode] = useState<'suggested' | 'keyword' | 'ai'>('ai');
  const [aiSearchSubmitted, setAiSearchSubmitted] = useState(false);

  const [supabaseCreators, setSupabaseCreators] = useState<Creator[]>([]);

useEffect(() => {
  async function loadSignedUpCreators() {
    if (!supabase) return;

    const [{ data, error }, { data: userData }, { data: engagementData }, { data: submissionData }] = await Promise.all([
      supabase.from('creator_profiles').select('*').eq('onboarding_completed', true),
      supabase.from('users').select('id, avatar_url').eq('role', 'creator'),
      supabase.from('engagements').select('creator_id, status'),
      supabase.from('submissions').select('creator_ref, status'),
    ]);

    if (error) {
      console.error('Failed to load signed-up creators', error);
      return;
    }

    const avatarMap = new Map((userData ?? []).map((u: { id: string; avatar_url: string | null }) => [u.id, u.avatar_url]));

    // completedEngagements/approvalRate used to be hardcoded to 0 regardless
    // of real activity — compute them from the same engagements/submissions
    // status data used elsewhere in the app.
    const statsById = new Map<string, { completed: number; total: number; approved: number; reviewed: number }>();
    const getStats = (id: string) => {
      let stats = statsById.get(id);
      if (!stats) {
        stats = { completed: 0, total: 0, approved: 0, reviewed: 0 };
        statsById.set(id, stats);
      }
      return stats;
    };
    for (const row of (engagementData ?? []) as { creator_id: string; status: string }[]) {
      const stats = getStats(row.creator_id);
      stats.total += 1;
      if (row.status === 'completed') stats.completed += 1;
    }
    for (const row of (submissionData ?? []) as { creator_ref: string; status: string }[]) {
      if (row.status !== 'approved' && row.status !== 'rejected') continue;
      const stats = getStats(row.creator_ref);
      stats.reviewed += 1;
      if (row.status === 'approved') stats.approved += 1;
    }

    const mappedCreators: Creator[] = (data ?? []).map((profile) => {
      const stats = statsById.get(profile.user_id);
      return {
      id: profile.user_id,
      name: profile.creator_name || profile.social_handle || 'Creator',
      bio: profile.bio || 'Campus creator building a verified RollerKluster profile.',
      niche: profile.content_categories?.[0] || 'Campus Lifestyle',
      contentCategories: profile.content_categories?.filter(Boolean) ?? ['Campus life'],
      isScholarshipStudent: profile.is_scholarship_student ?? false,
      platforms: [
        {
          name: profile.platform,
          followers: profile.follower_count ?? 0,
          handle: profile.social_handle || '@creator',
          username: profile.social_handle?.replace(/^@/, '') || 'creator',
          url: profile.social_profile_url || undefined,
        },
      ],
      engagementRate: profile.engagement_rate ?? 0,
      verified: profile.verification_status === 'verified',
      approvalStatus: 'approved',
      badge: profile.creator_rank || 'Bronze1',
      avatar: avatarMap.get(profile.user_id) ?? profile.avatar_url ?? undefined,
      portfolioItems: [],
      trainingCompleted: [],
      engagementHistory: [],
      reputationScore: profile.follower_count ? Math.min(100, Math.round(profile.follower_count / 5000)) : 0,
      completedEngagements: stats?.completed ?? 0,
      totalEngagements: stats?.total ?? 0,
      contentQualityScore: 0,
      approvalRate: stats && stats.reviewed > 0 ? Math.round((stats.approved / stats.reviewed) * 100) : 0,
      evaluations: [],
      joinedDate: profile.created_at ?? new Date().toISOString(),
      };
    });

    setSupabaseCreators(mappedCreators);
  }

  loadSignedUpCreators();
}, []);

  const allCreators = supabaseCreators.length > 0 ? supabaseCreators : creators;
const approvedCreators = allCreators.filter(c => c.approvalStatus === 'approved');
  const selectedCreator = approvedCreators.find(creator => creator.id === selectedCreatorId);
  const inviteCampaigns = campaigns.filter(campaign => campaign.status === 'open' || campaign.status === 'in_progress');
  const brandName = getBrandFirstName(sessionUser?.user_metadata?.full_name ?? sessionUser?.user_metadata?.name ?? sessionEmail);
  const aiMatchedCreators = aiMatches
    .map(match => {
      const creator = approvedCreators.find(item => item.id === match.creatorId);
      return creator ? { creator, match } : null;
    })
    .filter((item): item is { creator: Creator; match: AiCreatorMatch } => Boolean(item));

  const filteredCreators = useMemo(() => {
    const selectedLower = new Set(Array.from(selectedNiches).map(n => n.toLowerCase()));
    return [...approvedCreators]
      .filter(c => {
        if (selectedLower.size === 0) return true;
        return selectedLower.has((c.niche ?? '').toLowerCase()) ||
               (c.contentCategories ?? []).some(cat => selectedLower.has(cat.toLowerCase()));
      })
      .sort((a, b) => b.reputationScore - a.reputationScore);
  }, [approvedCreators, selectedNiches]);
  const hideCreatorDirectory = searchMode === 'ai' && aiSearchSubmitted;

  const availableNiches = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    approvedCreators.forEach(c => {
      [c.niche, ...(c.contentCategories ?? [])].forEach(cat => {
        if (!cat) return;
        const lower = cat.toLowerCase();
        if (!seen.has(lower)) { seen.add(lower); result.push(cat); }
      });
    });
    return result.sort((a, b) => a.localeCompare(b));
  }, [approvedCreators]);

  const topPerformerCount = approvedCreators.filter(c => {
    const label = rankLabel(c.badge);
    return label === 'Platinum' || label.startsWith('Gold');
  }).length;
  const findCreatorMatches = async () => {
    const prompt = matchPrompt.trim();
    if (!prompt) {
      setAiMatchError(bt.errDescribeNeed);
      return;
    }
    setAiMatching(true);
    setAiMatchError('');
    setAiNoMatchMessage('');
    setAiMatches([]);
    setAiSearchSubmitted(false);
    setInviteError('');
    try {
      const { data, error: sessionError } = supabase ? await supabase.auth.getSession() : { data: { session: null }, error: null };
      if (sessionError || !data.session?.access_token) {
        throw new Error(sessionError?.message ?? bt.errSignInBrand);
      }
      const response = await fetch('/api/creator-matching', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          language: lang,
          creators: approvedCreators.map(creator => ({
            id: creator.id,
            name: creator.name,
            bio: creator.bio,
            niche: creator.niche,
            categories: creator.contentCategories ?? [creator.niche],
            platforms: creator.platforms.map(platform => ({
              name: platform.name,
              followers: platform.followers,
              handle: platform.handle,
            })),
            engagementRate: creator.engagementRate,
            verified: creator.verified,
            rank: rankLabel(creator.badge),
            reputationScore: creator.reputationScore,
            contentQualityScore: creator.contentQualityScore,
            completedEngagements: creator.completedEngagements,
          })),
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || bt.errCouldNotMatch);
      }
      const payload = await response.json() as { matches?: AiCreatorMatch[]; noMatchMessage?: string };
      setAiMatches(payload.matches ?? []);
      setAiNoMatchMessage(payload.noMatchMessage ?? '');
      setAiSearchSubmitted(true);
    } catch (error) {
      setAiMatchError(error instanceof Error ? error.message : bt.errCouldNotMatch);
    } finally {
      setAiMatching(false);
    }
  };

  const inviteCreator = async (creator: Creator, score: number) => {
    setInviteError('');
    if (!selectedCampaignId) {
      setInviteError(bt.errChooseCampaignFirst);
      return;
    }
    setInvitingCreatorId(creator.id);
    try {
      await createEngagement(selectedCampaignId, creator.id, score);
      setMatchedCreators(current => current.includes(creator.id) ? current : [...current, creator.id]);
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : bt.errCouldNotInvite);
    } finally {
      setInvitingCreatorId(null);
    }
  };

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap">
          <header className="mb-7 flex flex-col items-center border-b border-border pb-7 text-center">
            <div className="relative mb-4 flex size-20 items-center justify-center">
              <style>{`
                @property --orb-c1 { syntax: '<color>'; initial-value: #4ade80; inherits: false; }
                @property --orb-c2 { syntax: '<color>'; initial-value: #22d3ee; inherits: false; }
                @property --orb-c3 { syntax: '<color>'; initial-value: #0ea5e9; inherits: false; }
                @keyframes orbColorCycle {
                  0%   { --orb-c1: #4a72d4; --orb-c2: #2550B7; --orb-c3: #1a3a8a; }
                  33%  { --orb-c1: #9e7fe0; --orb-c2: #7E5FD0; --orb-c3: #5a40a8; }
                  66%  { --orb-c1: #da8ef0; --orb-c2: #C96AE7; --orb-c3: #9a4ab8; }
                  100% { --orb-c1: #4a72d4; --orb-c2: #2550B7; --orb-c3: #1a3a8a; }
                }
                .orb-bg { animation: orbColorCycle 4s ease-in-out infinite; background: radial-gradient(circle at 38% 35%, var(--orb-c1) 0%, var(--orb-c2) 55%, var(--orb-c3) 100%); }
              `}</style>
              <svg className="absolute inset-0 animate-spin" style={{ animationDuration: aiMatching ? '0.8s' : '4s' }} width="80" height="80" viewBox="0 0 80 80" fill="none">
                <defs>
                  <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#7E5FD0" stopOpacity="0.1" />
                    <stop offset="100%" stopColor="#C96AE7" stopOpacity="0.85" />
                  </linearGradient>
                </defs>
                <circle cx="40" cy="40" r="36" stroke="url(#ringGrad)" strokeWidth="5" strokeDasharray="205 27" strokeLinecap="round" />
              </svg>
              <div className="orb-bg relative flex size-14 items-center justify-center rounded-full">
                {aiMatching ? (
                  <svg width="30" height="12" viewBox="0 0 30 12" fill="none">
                    <circle cx="8" cy="6" r="4" fill="rgba(255,255,255,0.88)" />
                    <circle cx="22" cy="6" r="4" fill="rgba(255,255,255,0.88)" />
                  </svg>
                ) : (
                  <svg width="30" height="12" viewBox="0 0 30 12" fill="none">
                    <path d="M3 8 Q6.5 2 10 8" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" strokeLinecap="round" />
                    <path d="M20 8 Q23.5 2 27 8" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            </div>
            <p className="text-lg font-semibold text-primary">{bt.findHello(brandName)}</p>
            <h1 className="mt-1 text-2xl font-semibold leading-tight tracking-normal text-foreground sm:text-3xl">{bt.findTitle}</h1>

            <div className="mt-6 flex overflow-x-auto border-b border-border">
              <SearchModeButton
                active={searchMode === 'suggested'}
                icon={<Flag className="size-4" />}
                label={bt.modeSuggested}
                onClick={() => {
                  setSearchMode('suggested');
                  setAiSearchSubmitted(false);
                  setSelectedNiches(new Set());
                }}
              />
              <SearchModeButton
                active={searchMode === 'keyword'}
                icon={<Search className="size-4" />}
                label={bt.modeFilter}
                onClick={() => setSearchMode('keyword')}
              />
              <SearchModeButton
                active={searchMode === 'ai'}
                icon={<Sparkles className="size-4" />}
                label={bt.modeAi}
                onClick={() => setSearchMode('ai')}
              />
            </div>

            {searchMode !== 'suggested' && (
              <div className="mt-4 w-full max-w-2xl text-left">
                {searchMode === 'ai' && (
                  <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="relative">
                      <Sparkles className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={matchPrompt}
                        onChange={(event) => setMatchPrompt(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') void findCreatorMatches();
                        }}
                        placeholder={bt.aiPlaceholder}
                        className="h-12 rounded-[4px] border-gray-500 bg-white pl-11 text-[15px] shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                      />
                    </div>
                    <Button className="h-12 rounded-[4px] bg-primary px-5 text-white" onClick={() => void findCreatorMatches()} disabled={aiMatching}>
                      {aiMatching ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                      {bt.match}
                    </Button>
                  </div>
                )}

                {searchMode === 'keyword' && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {availableNiches.map(niche => (
                      <button
                        key={niche}
                        type="button"
                        onClick={() => setSelectedNiches(prev => {
                          const next = new Set(prev);
                          const lower = niche.toLowerCase();
                          next.has(lower) ? next.delete(lower) : next.add(lower);
                          return next;
                        })}
                        className={cn(
                          'rounded-full border px-4 py-1.5 text-sm font-medium transition',
                          selectedNiches.has(niche.toLowerCase())
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-white text-muted-foreground hover:border-primary/50 hover:text-foreground',
                        )}
                      >
                        {categoryLabel(niche)}
                      </button>
                    ))}
                    {selectedNiches.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedNiches(new Set())}
                        className="rounded-full border border-border px-4 py-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
                      >
                        {bt.clear}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </header>

          <div className="space-y-5">
            <section className="space-y-4">
              {(aiMatchError || inviteError) && (
                <div className="px-1 py-2 text-sm font-semibold text-red-600">
                  {aiMatchError || inviteError}
                </div>
              )}
              {aiNoMatchMessage && (
                <div className="rounded-[10px] border border-border bg-muted/40 px-5 py-4 text-sm text-muted-foreground">
                  {aiNoMatchMessage}
                </div>
              )}
                {aiMatchedCreators.length > 0 && (
                  <div className="border-t border-border">
                    <div className="flex items-center justify-between gap-3 px-5 py-4">
                      <div>
                        <p className="text-sm font-semibold">{bt.bestMatches}</p>
                        <p className="text-xs text-muted-foreground">{bt.rankedCount(aiMatchedCreators.length)}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Select value={selectedCampaignId} onValueChange={setSelectedCampaignId}>
                          <SelectTrigger className="h-9 w-full rounded-[6px] border-border bg-white sm:w-auto sm:min-w-[210px]">
                            <SelectValue placeholder={inviteCampaigns.length ? bt.campaignToInvite : bt.noActiveCampaigns} />
                          </SelectTrigger>
                          <SelectContent>
                            {inviteCampaigns.map(campaign => (
                              <SelectItem key={campaign.id} value={campaign.id}>{campaign.title}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => {
                          setAiMatches([]);
                          setAiSearchSubmitted(false);
                        }}>
                          {bt.clear}
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-3 px-4 pb-4 lg:grid-cols-2">
                      {aiMatchedCreators.map(({ creator, match }) => {
                        const primaryPlatform = creator.platforms.reduce((largest, platform) => platform.followers > largest.followers ? platform : largest, creator.platforms[0]);
                        return (
                          <div key={creator.id} className="rounded-[10px] border border-border bg-white p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 gap-3">
                                <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-white">
                                  {creator.avatar
                                    ? <img src={creator.avatar} alt={creator.name} className="size-full object-cover" />
                                    : initials(creator.name)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="truncate text-sm font-semibold">{creator.name}</p>
                                    <Badge variant="secondary" className="rounded-full">{bt.fit(match.score)}</Badge>
                                  </div>
                                  <p className="mt-1 text-xs font-semibold text-primary">{categoryLabel(creator.niche)}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">{primaryPlatform?.name ?? bt.platforms} · {bt.followersCount(formatFollowers(primaryPlatform?.followers ?? 0))} · {bt.engagementPct(creator.engagementRate)}</p>
                                </div>
                              </div>
                            </div>
                            <div className="mt-4 space-y-2">
                              {match.reasons.filter(r => !r.toLowerCase().startsWith('matches campaign terms')).slice(0, 3).map(reason => (
                                <div key={reason} className="flex gap-2 text-sm leading-5 text-muted-foreground">
                                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                                  <p>{reason}</p>
                                </div>
                              ))}
                            </div>
                            <div className="mt-4 flex flex-wrap justify-end gap-2">
                              <Button variant="outline" size="sm" className="border-border bg-white" onClick={() => setSelectedCreatorId(creator.id)}>
                                {bt.viewProfile}
                              </Button>
                              <Button size="sm" className="bg-primary text-white" onClick={() => void inviteCreator(creator, match.score)} disabled={invitingCreatorId === creator.id}>
                                {invitingCreatorId === creator.id ? <Loader2 className="size-3.5 animate-spin" /> : <Handshake className="size-3.5" />}
                                {bt.invite}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {matchedCreators.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-primary/20 bg-primary/5 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex -space-x-2">
                      {matchedCreators.slice(0, 4).map(id => {
                        const c = approvedCreators.find(cr => cr.id === id);
                        return c ? (
                          <div key={id} className="flex size-8 items-center justify-center rounded-full border-2 border-white bg-primary text-xs font-semibold text-white">
                            {initials(c.name)}
                          </div>
                        ) : null;
                      })}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {bt.shortlistedCount(matchedCreators.length)}
                      </p>
                      <p className="text-xs text-muted-foreground">{bt.selectCampaignBelow}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={selectedCampaignId} onValueChange={setSelectedCampaignId}>
                      <SelectTrigger className="h-8 w-full rounded-[6px] border-border bg-white text-xs sm:w-auto sm:min-w-[200px]">
                        <SelectValue placeholder={inviteCampaigns.length ? bt.chooseCampaign : bt.noActiveCampaigns} />
                      </SelectTrigger>
                      <SelectContent>
                        {inviteCampaigns.map(campaign => (
                          <SelectItem key={campaign.id} value={campaign.id}>{campaign.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-8 bg-primary text-xs text-white"
                      disabled={!selectedCampaignId || invitingCreatorId !== null}
                      onClick={async () => {
                        for (const id of matchedCreators) {
                          const creator = approvedCreators.find(c => c.id === id);
                          if (creator) await inviteCreator(creator, creator.reputationScore);
                        }
                        setMatchedCreators([]);
                      }}
                    >
                      <Handshake className="size-3.5" />
                      {bt.inviteAll}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-muted-foreground"
                      onClick={() => setMatchedCreators([])}
                    >
                      {bt.clear}
                    </Button>
                  </div>
                </div>
              )}

              {!hideCreatorDirectory && (
                <div className="flex justify-end">
                  <div className="flex rounded-[10px] border border-border bg-white p-1">
                    <button type="button" onClick={() => setCreatorView('list')} className={cn('flex size-8 items-center justify-center rounded-[8px] transition', creatorView === 'list' ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted')}>
                      <List className="size-4" />
                    </button>
                    <button type="button" onClick={() => setCreatorView('grid')} className={cn('flex size-8 items-center justify-center rounded-[8px] transition', creatorView === 'grid' ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted')}>
                      <Grid2X2 className="size-4" />
                    </button>
                  </div>
                </div>
              )}

              {!hideCreatorDirectory && <div className="panel overflow-hidden">
                {filteredCreators.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
                    <Users className="mb-3 size-8 text-muted-foreground/50" />
                    <p className="text-sm font-medium">{bt.noCreatorsMatch}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{bt.adjustFilters}</p>
                  </div>
                ) : (
                  <div className={cn(creatorView === 'list' ? 'divide-y divide-border' : 'grid gap-3 p-4 md:grid-cols-2')}>
                    {filteredCreators.map(creator => {
                      const primaryPlatform = creator.platforms.reduce((largest, platform) => platform.followers > largest.followers ? platform : largest, creator.platforms[0]);
                      return (
                        <div
                          key={creator.id}
                          onClick={() => setSelectedCreatorId(creator.id)}
                          className={cn(
                            'grid cursor-pointer gap-4 transition hover:bg-muted/45',
                            creatorView === 'list'
                              ? 'px-5 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:grid-cols-[minmax(0,1fr)_170px_170px_210px]'
                              : 'rounded-[12px] border border-border bg-white p-4',
                          )}
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-white">
                              {creator.avatar ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={creator.avatar} alt={creator.name} className="size-full object-cover" />
                              ) : (
                                initials(creator.name)
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-sm font-semibold text-foreground">{creator.name}</h3>
                                {creator.verified && (
                                <span className="rank-chip bg-primary/10 text-primary border-primary/20">
                                    <CheckCircle2 className="size-3" />
                                    {bt.verifiedCreator}
                                  </span>
                                )}
                                <span className={cn('rank-chip', rankStyle(creator.badge))}>
                                  <RankBadgeIcon rank={rankLabel(creator.badge)} className="size-4" />
                                  {rankLabel(creator.badge)}
                                </span>
                              </div>
                              <p className="mt-1 text-xs font-medium text-primary">{categoryLabel(creator.niche)}</p>
                              <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{creator.bio}</p>
                              <p className="mt-1.5 text-xs text-muted-foreground lg:hidden">{primaryPlatform.name} · {bt.followersCount(formatFollowers(primaryPlatform.followers))} · {bt.engShort(creator.engagementRate)}</p>
                            </div>
                          </div>

                          <div className="hidden lg:block">
                            <p className="text-sm font-medium">{primaryPlatform.name}</p>
                            <p className="text-xs text-muted-foreground">{bt.followersCount(formatFollowers(primaryPlatform.followers))}</p>
                          </div>

                          <div className="hidden lg:grid lg:grid-cols-1 lg:gap-2">
                            <Metric label={bt.engagementRate} value={`${creator.engagementRate}%`} />
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <div className="flex flex-wrap gap-1.5 lg:hidden">
                              {creator.platforms.slice(0, 3).map(platform => (
                                <span key={platform.name} className="platform-pill">{platform.name}</span>
                              ))}
                            </div>
                            <Button
                              variant={matchedCreators.includes(creator.id) ? 'secondary' : 'default'}
                              className="h-8 text-xs"
                              onClick={(event) => {
                                event.stopPropagation();
                                setMatchedCreators((current) => current.includes(creator.id) ? current : [...current, creator.id]);
                              }}
                            >
                              <Handshake className="size-3.5" />
                              {matchedCreators.includes(creator.id) ? bt.shortlisted : bt.shortlist}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>}
            </section>
          </div>
        </div>
      </main>
      {selectedCreator && (
        <CreatorPortfolioOverlay
          creator={selectedCreator}
          campaigns={campaigns}
          engagements={engagements.filter(engagement => engagement.creatorId === selectedCreator.id)}
          submissions={submissions}
          onInvite={(campaignId) => createEngagement(campaignId, selectedCreator.id, selectedCreator.reputationScore)}
          onClose={() => setSelectedCreatorId(null)}
        />
      )}
    </div>
  );
}

function SearchModeButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition',
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function Metric({ label, value, icon }: { label: string; value: string | number; icon?: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-foreground">{value}{icon}</p>
    </div>
  );
}

function CreatorPortfolioOverlay({
  creator,
  campaigns,
  engagements,
  submissions,
  onInvite,
  onClose,
}: {
  creator: Creator;
  campaigns: Campaign[];
  engagements: Engagement[];
  submissions: Submission[];
  onInvite: (campaignId: string) => void;
  onClose: () => void;
}) {
  const bt = useBrandT();
  const categoryLabel = useCategoryLabel();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCampaignId, setInviteCampaignId] = useState('');
  const { month, year } = getMonthYear();
  const monthlyPerformance = getCreatorMonthlyPerformance(creator, submissions, campaigns, month, year);
  const creatorSubmissions = getCreatorMonthlySubmissionsForDisplay(creator.id, submissions, month, year);
  const approvedSubmissions = creatorSubmissions.filter(isSubmissionApproved);
  const totalFollowers = creator.platforms.reduce((sum, platform) => sum + platform.followers, 0);
  const primaryPlatform = creator.platforms.reduce((largest, platform) => platform.followers > largest.followers ? platform : largest, creator.platforms[0]);
  const invitedCampaignIds = new Set(engagements.filter(engagement => engagement.status !== 'declined').map(engagement => engagement.campaignId));
  const inviteCampaigns = campaigns
    .filter(campaign => campaign.status === 'open' || campaign.status === 'in_progress')
    .filter(campaign => !invitedCampaignIds.has(campaign.id));
  const activeInvitations = engagements
    .filter(engagement => engagement.status === 'matched' || engagement.status === 'in_discussion' || engagement.status === 'accepted' || engagement.status === 'active')
    .map(engagement => campaigns.find(campaign => campaign.id === engagement.campaignId))
    .filter((campaign): campaign is Campaign => Boolean(campaign));
  // Real categories only (this used to append invented skills such as
  // "Brand-safe content" to every creator).
  const skillTags = creator.contentCategories?.length ? creator.contentCategories : [creator.niche];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-slate-950/40 p-0 sm:p-4">
      <div className="relative mx-auto grid min-h-dvh w-full max-w-[980px] transform-gpu overflow-hidden border border-border bg-white shadow-xl sm:my-6 sm:min-h-0 sm:rounded-[16px] lg:grid-cols-[330px_minmax(0,1fr)]">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          aria-label={bt.closeProfile}
        >
          <X className="size-4" />
        </button>

        <aside className="border-b border-border bg-muted/25 p-4 sm:p-6 lg:border-b-0 lg:border-r">
          <div className="overflow-hidden rounded-[12px] border border-border bg-white">
            <div className="aspect-[4/5] bg-[linear-gradient(145deg,#f7ecfb,#f8fafc)]">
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
          </div>

          <div className="mt-5 space-y-4">
            <OverlayInfo icon={<DollarSign className="size-4" />} label={bt.rankStatus} value={monthlyPerformance.currentRank} />
            <OverlayInfo icon={<ShieldCheck className="size-4" />} label={bt.categoryNiche} value={categoryLabel(creator.niche)} />
            <OverlayInfo icon={<TrendingUp className="size-4" />} label={bt.engagementRate} value={`${creator.engagementRate}%`} />
            <OverlayInfo icon={<Users className="size-4" />} label={bt.followerCount} value={formatFollowers(totalFollowers)} />
            <OverlayInfo icon={<GraduationCap className="size-4" />} label={bt.university} value={[creator.faculty, creator.university].filter(Boolean).join(' · ') || bt.notSet} />
          </div>

          <div className="mt-6 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">{bt.platforms}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {creator.platforms.map(platform => (
                <PlatformProfileCard key={`${platform.name}-${platform.handle}`} platform={platform} />
              ))}
            </div>
          </div>

          <div className="mt-6 border-t border-border pt-5">
            <h3 className="text-sm font-semibold text-foreground">{bt.socialAccounts}</h3>
            {/* Real handles only — this used to show an invented name@rollerkluster.com address. */}
            <ul className="mt-3 space-y-2">
              {creator.platforms.map(platform => (
                <li key={`${platform.name}-${platform.handle}`} className="flex items-center gap-2 text-sm">
                  <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                  {platform.url ? (
                    <a href={platform.url} target="_blank" rel="noreferrer" className="truncate font-semibold text-primary hover:underline">{platform.name} {platform.handle}</a>
                  ) : (
                    <span className="truncate font-semibold">{platform.name} {platform.handle}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <main className="min-w-0 p-4 sm:p-6">
          <header className="border-b border-border pb-5">
            <div className="flex items-start justify-between gap-4 pr-10">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-normal text-foreground sm:text-2xl">{creator.name}</h2>
                  {creator.verified && <CheckCircle2 className="size-5 text-primary" />}
                </div>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">{bt.campusCreator(monthlyPerformance.currentRank)}</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                <DialogTrigger asChild>
                  <Button className="bg-primary text-white">
                    {bt.inviteToCampaign}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{bt.inviteTitle(creator.name)}</DialogTitle>
                    <DialogDescription>{bt.inviteDesc}</DialogDescription>
                  </DialogHeader>
                  <div className="grid gap-3">
                    <Select value={inviteCampaignId} onValueChange={setInviteCampaignId}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder={inviteCampaigns.length ? bt.chooseCampaign : bt.noAvailableCampaigns} />
                      </SelectTrigger>
                      <SelectContent>
                        {inviteCampaigns.map(campaign => (
                          <SelectItem key={campaign.id} value={campaign.id}>
                            {campaign.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {activeInvitations.length > 0 && (
                      <div className="rounded-[10px] border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                        {bt.alreadyInvited(activeInvitations.map(campaign => campaign.title).join(', '))}
                      </div>
                    )}
                  </div>
                  <DialogFooter>
                    <Button
                      className="bg-primary text-white"
                      disabled={!inviteCampaignId}
                      onClick={() => {
                        if (!inviteCampaignId) return;
                        onInvite(inviteCampaignId);
                        setInviteCampaignId('');
                        setInviteOpen(false);
                      }}
                    >
                      {bt.sendInvitation}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
            <p className="mt-5 max-w-2xl text-sm leading-6 text-muted-foreground">{creator.bio}</p>
          </header>

          <section className="grid gap-3 border-b border-border py-5 sm:grid-cols-2 xl:grid-cols-4">
            <OverlayStat label={bt.rankProgress} value={`${monthlyPerformance.rankProgressPercentage}%`} />
            <OverlayStat label={bt.approved} value={monthlyPerformance.totalContentApproved} />
            <OverlayStat label={bt.monthlyViews} value={formatFollowers(monthlyPerformance.totalViews)} />
            <OverlayStat label={bt.creatorScore} value={creator.reputationScore} />
          </section>

          <section className="border-b border-border py-5">
            <h3 className="text-sm font-semibold text-foreground">{bt.approvedExamples}</h3>
            <div className="mt-4 space-y-3">
              {approvedSubmissions.length === 0 ? (
                <p className="text-sm text-muted-foreground">{bt.noApprovedExamples}</p>
              ) : approvedSubmissions.slice(0, 3).map(submission => {
                const campaign = campaigns.find(item => item.id === submission.campaignId);
                return (
                  <a key={submission.id} href={submission.contentUrl ?? submission.link} target="_blank" rel="noreferrer" className="block rounded-[10px] border border-border bg-white p-3 transition hover:bg-muted/35">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{submission.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{campaign?.title ?? 'Campaign'} · {submission.platform ?? 'Content'}</p>
                      </div>
                      <p className="shrink-0 text-xs font-semibold text-primary">{bt.viewsCount((submission.views ?? 0).toLocaleString())}</p>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>

          <section className="border-b border-border py-5">
            <h3 className="text-sm font-semibold text-foreground">{bt.contentCategories}</h3>
            <div className="mt-4 flex flex-wrap gap-2">
              {Array.from(new Set(skillTags)).map(tag => (
                <Badge key={tag} variant="outline" className="rounded-full border-border bg-white">{categoryLabel(tag)}</Badge>
              ))}
            </div>
          </section>

          <section className="py-5">
            <h3 className="text-sm font-semibold text-foreground">{bt.performanceSummary}</h3>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <OverlayStat label={bt.impressions} value={formatFollowers(monthlyPerformance.totalImpressions)} />
              <OverlayStat label={bt.avgEngagement} value={`${monthlyPerformance.averageEngagementRate}%`} />
              <OverlayStat
                label={bt.completionRate}
                value={`${creator.totalEngagements > 0 ? Math.round((creator.completedEngagements / creator.totalEngagements) * 100) : 0}%`}
              />
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

function OverlayInfo({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 text-muted-foreground">{icon}</div>
      <div>
        <p className="text-sm font-semibold text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function PlatformProfileCard({ platform }: { platform: Creator['platforms'][number] }) {
  const bt = useBrandT();
  const Icon = getPlatformIcon(platform.name);
  const logoSrc = getPlatformLogo(platform.name);
  const clickable = Boolean(platform.url);
  const content = logoSrc ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoSrc} alt={`${platform.name} logo`} className="size-6 object-contain" />
  ) : (
    <Icon className="size-5" />
  );

  if (!clickable) {
    return (
      <div className="flex size-11 items-center justify-center rounded-[10px] border border-border bg-white text-muted-foreground opacity-50">
        {content}
      </div>
    );
  }

  return (
    <a
      href={platform.url}
      target="_blank"
      rel="noreferrer"
      className="flex size-11 cursor-pointer items-center justify-center rounded-[10px] border border-border bg-white text-primary transition hover:-translate-y-0.5 hover:border-primary/20 hover:bg-blue-50 hover:shadow-sm"
      aria-label={bt.openPlatformProfile(platform.name, platform.handle)}
    >
      {content}
    </a>
  );
}

function getPlatformLogo(platform: string) {
  if (platform === 'Instagram') return '/platforms/instagram.png';
  if (platform === 'TikTok') return '/platforms/tiktok.png';
  if (platform === 'YouTube') return '/platforms/youtube.png';
  return undefined;
}

function getPlatformIcon(platform: string) {
  if (platform === 'Facebook') return Facebook;
  if (platform === 'LinkedIn') return Linkedin;
  if (platform === 'Twitter' || platform === 'X') return Twitter;
  if (platform === 'Twitch') return Twitch;
  return ExternalLink;
}

function OverlayStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}
