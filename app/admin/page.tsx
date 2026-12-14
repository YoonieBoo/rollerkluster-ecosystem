'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-client';
import { Sidebar } from '@/components/sidebar';
import { PayoutsPanel } from '@/components/payouts-panel';
import { useApp } from '@/lib/app-context';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CheckCircle2, ChevronsUpDown, MoreHorizontal, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { brandRankLabel, statusTone } from '@/lib/platform-utils';
import { RankBadge } from '@/components/rank-badge';
import { useBrandT } from '@/lib/translations-brand';
import { postApi } from '@/lib/api-client';
import { useCategoryLabel, useStatusText } from '@/lib/language-context';
import {
  getMonthYear,
  getNextRankRequirement,
  getTotalScholarshipHours,
  type CreatorRank,
} from '@/lib/creator-performance';
import { getCreatorMonthlyPerformance } from '@/lib/creator-performance-source';
import type { Submission } from '@/lib/mock-data';

const creatorApprovalStatusStyles = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  approved: 'border-green-200 bg-green-50 text-green-700',
  rejected: 'border-red-200 bg-red-50 text-red-700',
};

function approvalStatusLabel(status: string) {
  if (status === 'pending') return 'Pending';
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return status;
}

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

function brandRank(rank?: string) {
  return brandRankLabel(rank);
}

function initials(name: string) {
  return name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
}

type ReviewDraft = {
  feedback: string;
  rejectedReason: string;
  views: string;
  impressions: string;
  likes: string;
  comments: string;
  shares: string;
  saves: string;
  engagementRate: string;
  cpiScore: string;
};

const emptyReviewDraft: ReviewDraft = {
  feedback: '',
  rejectedReason: '',
  views: '',
  impressions: '',
  likes: '',
  comments: '',
  shares: '',
  saves: '',
  engagementRate: '',
  cpiScore: '',
};

type RealCreatorApplication = {
  userId: string;
  creatorName: string | null;
  email: string | null;
  platform: string;
  socialHandle: string;
  followerCount: number | null;
  contentCategories: string[];
  university: string | null;
  faculty: string | null;
  onboardingCompleted: boolean | null;
  verificationStatus: string;
  createdAt: string | null;
  /** False for creators who signed up but never finished onboarding. */
  hasProfile: boolean;
};

type LifecycleStage = 'registered' | 'submitted' | 'pending' | 'approved' | 'rejected';

function getLifecycleStage(applicant: RealCreatorApplication): LifecycleStage {
  if (applicant.verificationStatus === 'verified') return 'approved';
  if (applicant.verificationStatus === 'rejected') return 'rejected';
  if (applicant.onboardingCompleted) return 'pending';
  return 'registered';
}

export default function GovernanceAdmin() {
  const { creators, campaigns, engagements, submissions, approveCreator, rejectCreator, reviewSubmission, updateEngagementStatus, isCampaignManager } = useApp();
  const [activeTab, setActiveTab] = useState<'approvals' | 'lifecycle' | 'submissions' | 'performance' | 'ranks' | 'payouts'>('approvals');
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>({});
  const [realApplicants, setRealApplicants] = useState<RealCreatorApplication[]>([]);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [applicationError, setApplicationError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const bt = useBrandT();
  const statusText = useStatusText();
  const categoryLabel = useCategoryLabel();

  useEffect(() => {
    void fetchRealApplicants();
  }, []);

  const fetchRealApplicants = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('creator_profiles')
      .select('user_id, creator_name, platform, social_handle, follower_count, content_categories, university, faculty, onboarding_completed, verification_status, created_at')
      .order('created_at', { ascending: false });
    if (error) { console.error('fetchRealApplicants:', error.message); return; }
    if (!data) return;
    // All creator accounts, so the team can also follow up with creators who
    // signed up but never finished onboarding (they have no profile row).
    const { data: users } = await supabase
      .from('users')
      .select('id, email, full_name, created_at')
      .eq('role', 'creator');
    const emailMap = Object.fromEntries((users ?? []).map(u => [u.id as string, u.email as string]));
    const profileIds = new Set(data.map(row => row.user_id as string));
    const unfinished: RealCreatorApplication[] = (users ?? [])
      .filter(u => !profileIds.has(u.id as string))
      .map(u => ({
        userId: u.id as string,
        creatorName: (u.full_name as string | null) ?? null,
        email: (u.email as string | null) ?? null,
        platform: '',
        socialHandle: '',
        followerCount: null,
        contentCategories: [],
        university: null,
        faculty: null,
        onboardingCompleted: false,
        verificationStatus: 'not_started',
        createdAt: (u.created_at as string | null) ?? null,
        hasProfile: false,
      }));
    setRealApplicants([...data.map(row => ({
      userId: row.user_id as string,
      creatorName: row.creator_name as string | null,
      email: emailMap[row.user_id as string] ?? null,
      platform: row.platform as string,
      socialHandle: row.social_handle as string,
      followerCount: (row.follower_count as number | null) ?? null,
      contentCategories: (row.content_categories as string[] | null) ?? [],
      university: row.university as string | null,
      faculty: row.faculty as string | null,
      onboardingCompleted: row.onboarding_completed as boolean | null,
      verificationStatus: (row.verification_status as string) ?? 'pending_review',
      createdAt: row.created_at as string | null,
      hasProfile: true,
    })), ...unfinished]);
  };

  const setVerification = async (userId: string, verificationStatus: 'verified' | 'rejected') => {
    setApplicationError('');
    setApprovingId(userId);
    try {
      // Server route: the database does not let a brand edit a creator's
      // profile directly, so a browser update was silently ignored.
      await postApi('/api/creators/verification', { creatorId: userId, status: verificationStatus });
    } catch (error) {
      console.error('APPLICATION UPDATE FAILED', error);
      setApplicationError(`${bt.errUpdateApplication} ${error instanceof Error ? error.message : ''}`.trim());
    }
    await fetchRealApplicants();
    setApprovingId(null);
  };
  const approveRealCreator = (userId: string) => setVerification(userId, 'verified');
  const rejectRealCreator = (userId: string) => setVerification(userId, 'rejected');

  const pendingCreators = creators.filter(c => c.approvalStatus === 'pending');
  const recentActivity = engagements
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 10);
  const campaignInvitations = engagements
    .filter(engagement => engagement.status === 'matched' || engagement.status === 'in_discussion')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const { month, year } = getMonthYear();
  const approvedCreators = creators.filter(c => c.approvalStatus === 'approved');
  const monthlyPerformance = approvedCreators.map(creator => getCreatorMonthlyPerformance(creator, submissions, campaigns, month, year));
  const pendingSubmissions = submissions.filter(submission => submission.status === 'pending_review' || submission.status === 'submitted');
  const topPerformingCreators = [...monthlyPerformance].sort((a, b) => b.totalViews - a.totalViews).slice(0, 5);
  const closeToNextRank = monthlyPerformance.filter(performance => performance.rankProgressPercentage >= 70 && performance.nextRank).slice(0, 5);
  const totalHoursThisMonth = monthlyPerformance.reduce((sum, performance) => sum + performance.scholarshipHoursEarned, 0);

  const getDraft = (submissionId: string) => reviewDrafts[submissionId] ?? emptyReviewDraft;
  const updateDraft = (submissionId: string, field: keyof ReviewDraft, value: string) => {
    setReviewDrafts(current => ({
      ...current,
      [submissionId]: {
        ...emptyReviewDraft,
        ...current[submissionId],
        [field]: value,
      },
    }));
  };
  const reviewWithDraft = async (submission: Submission, status: Submission['status']) => {
    const draft = getDraft(submission.id);
    setReviewError('');
    setReviewingId(submission.id);
    try {
      await reviewSubmission(submission.id, status, draft.feedback || draft.rejectedReason, {
      staffFeedback: draft.feedback,
      rejectedReason: draft.rejectedReason,
      views: toOptionalNumber(draft.views),
      impressions: toOptionalNumber(draft.impressions),
      likes: toOptionalNumber(draft.likes),
      comments: toOptionalNumber(draft.comments),
      shares: toOptionalNumber(draft.shares),
      saves: toOptionalNumber(draft.saves),
      engagementRate: toOptionalNumber(draft.engagementRate),
      cpiScore: toOptionalNumber(draft.cpiScore),
      });
    } catch (error) {
      setReviewError(`${bt.errReviewNotSaved} ${error instanceof Error ? error.message : ''}`.trim());
    } finally {
      setReviewingId(null);
    }
  };

  const getEngagementStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-50 text-green-700 border-green-200';
      case 'active':
        return 'bg-primary/10 text-primary border-primary/20';
      case 'in_discussion':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'matched':
        return 'bg-primary/10 text-primary border-primary/20';
      default:
        return 'bg-gray-50 text-gray-700 border-gray-200';
    }
  };

  const getStatusLabel = (status: string) => {
    if (status === 'in_discussion') return 'In Discussion';
    if (status === 'in_progress') return 'In Progress';
    return status.charAt(0).toUpperCase() + status.slice(1);
  };

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground">{bt.apTitle}</h1>
            <p className="text-muted-foreground mt-1">{bt.apSub}</p>
          </div>

          {/* Tabs */}
          <div className="mb-6 flex gap-2 overflow-x-auto border-b border-border pb-px">
            {([...(['approvals', 'lifecycle', 'submissions', 'performance', 'ranks'] as const), ...(isCampaignManager ? (['payouts'] as const) : [])]).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                  activeTab === tab
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab === 'approvals' && bt.tabApprovals}
                {tab === 'lifecycle' && bt.tabLifecycle}
                {tab === 'submissions' && bt.tabSubmissions}
                {tab === 'performance' && bt.tabPerformance}
                {tab === 'ranks' && bt.tabRanks}
                {tab === 'payouts' && 'Payouts'}
              </button>
            ))}
          </div>

          {/* Content */}
          {activeTab === 'approvals' && (
            <div className="space-y-6">
              {applicationError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{applicationError}</p>}
              {realApplicants.length === 0 ? (
                <Card className="p-12 text-center border border-border rounded-xl shadow-sm">
                  <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-4" />
                  <p className="text-foreground font-medium">{bt.noApplications}</p>
                  <p className="text-muted-foreground text-sm">{bt.allReviewed}</p>
                </Card>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
                  <div className="hidden grid-cols-[minmax(220px,1.6fr)_minmax(120px,1fr)_110px_140px_130px_80px] items-center gap-5 border-b border-border bg-white px-6 py-3 text-xs font-semibold text-gray-400 xl:grid">
                    {[bt.colCreator, bt.colPlatform, bt.colApplied, bt.colCategories, bt.colStatus, bt.colAction].map((label) => (
                      <span key={label} className={cn('inline-flex items-center gap-1', label === bt.colAction && 'justify-end')}>
                        {label}
                        <ChevronsUpDown className="size-3 text-gray-300" />
                      </span>
                    ))}
                  </div>

                  <div className="divide-y divide-gray-100">
                    {realApplicants.map(applicant => {
                      const statusStyle = applicant.verificationStatus === 'verified'
                        ? creatorApprovalStatusStyles.approved
                        : applicant.verificationStatus === 'rejected'
                          ? creatorApprovalStatusStyles.rejected
                          : creatorApprovalStatusStyles.pending;
                      const statusText = !applicant.hasProfile ? bt.signupNotFinished
                        : applicant.verificationStatus === 'verified' ? bt.approved
                        : applicant.verificationStatus === 'rejected' ? bt.rejected : bt.pending;
                      const displayName = applicant.creatorName ?? applicant.email ?? 'Creator';
                      const isActing = approvingId === applicant.userId;
                      return (
                        <div
                          key={applicant.userId}
                          className="grid gap-4 bg-white px-4 py-5 transition hover:bg-gray-50/60 xl:grid-cols-[minmax(220px,1.6fr)_minmax(120px,1fr)_110px_140px_130px_80px] xl:items-center xl:gap-5 xl:px-6 xl:py-4"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-primary">
                              {initials(displayName)}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{applicant.email ?? ''}</p>
                              {(applicant.university ?? applicant.faculty) && (
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">{[applicant.faculty, applicant.university].filter(Boolean).join(' · ')}</p>
                              )}
                            </div>
                          </div>

                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{bt.colPlatform}</p>
                            <p className="text-sm font-medium text-gray-500">{applicant.platform}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{applicant.socialHandle}</p>
                          </div>

                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{bt.colApplied}</p>
                            <p className="text-sm font-medium text-gray-500">{applicant.createdAt ? new Date(applicant.createdAt).toLocaleDateString() : '—'}</p>
                          </div>

                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{bt.colCategories}</p>
                            <p className="text-sm font-medium text-gray-500 truncate">{applicant.contentCategories.slice(0, 2).map(categoryLabel).join(', ') || '—'}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{bt.followersWord((applicant.followerCount ?? 0).toLocaleString())}</p>
                          </div>

                          <div className="flex items-center justify-between gap-3 xl:justify-start">
                            <p className="text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{bt.colStatus}</p>
                            <span className={cn('inline-flex min-w-[78px] justify-center rounded-full border px-3 py-1.5 text-xs font-semibold', statusStyle)}>
                              {statusText}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3 xl:justify-end">
                            <p className="text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{bt.colAction}</p>
                            {applicant.hasProfile && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="size-8 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700" disabled={isActing}>
                                  <MoreHorizontal className="size-4" />
                                  <span className="sr-only">{bt.actionsFor(displayName)}</span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-36">
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => void approveRealCreator(applicant.userId)} className="text-green-700 focus:text-green-700">
                                  {bt.approve}
                                </DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onClick={() => void rejectRealCreator(applicant.userId)}>
                                  {bt.reject}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'lifecycle' && (() => {
            const stageOf = (a: RealCreatorApplication) => getLifecycleStage(a);
            const total = realApplicants.length;
            const submitted = realApplicants.filter(a => stageOf(a) !== 'registered').length;
            const pending = realApplicants.filter(a => stageOf(a) === 'pending').length;
            const approved = realApplicants.filter(a => stageOf(a) === 'approved').length;
            const rejected = realApplicants.filter(a => stageOf(a) === 'rejected').length;

            const stageConfig: { key: LifecycleStage; label: string; count: number; color: string; barColor: string }[] = [
              { key: 'registered', label: bt.stageRegistered, count: total, color: 'bg-blue-50 border-blue-200 text-blue-700', barColor: 'bg-blue-400' },
              { key: 'submitted', label: bt.stageSubmitted, count: submitted, color: 'bg-indigo-50 border-indigo-200 text-indigo-700', barColor: 'bg-indigo-400' },
              { key: 'pending', label: bt.stagePending, count: pending, color: 'bg-amber-50 border-amber-200 text-amber-700', barColor: 'bg-amber-400' },
              { key: 'approved', label: bt.stageApproved, count: approved, color: 'bg-green-50 border-green-200 text-green-700', barColor: 'bg-green-500' },
            ];

            const stageBadgeStyle: Record<LifecycleStage, string> = {
              registered: 'border-blue-200 bg-blue-50 text-blue-700',
              submitted: 'border-indigo-200 bg-indigo-50 text-indigo-700',
              pending: 'border-amber-200 bg-amber-50 text-amber-700',
              approved: 'border-green-200 bg-green-50 text-green-700',
              rejected: 'border-red-200 bg-red-50 text-red-700',
            };
            const stageBadgeLabel: Record<LifecycleStage, string> = {
              registered: bt.stageRegistered,
              submitted: bt.stageSubmitted,
              pending: bt.stagePending,
              approved: bt.stageApproved,
              rejected: bt.stageRejected,
            };

            return (
              <div className="space-y-6">
                {/* Funnel stats */}
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {stageConfig.map(stage => (
                    <div key={stage.key} className={cn('rounded-xl border p-4', stage.color)}>
                      <p className="text-xs font-semibold uppercase opacity-70">{stage.label}</p>
                      <p className="mt-2 text-3xl font-semibold tracking-tight">{stage.count}</p>
                      <p className="mt-1 text-xs opacity-70">
                        {bt.pctOfRegistered(total > 0 ? Math.round((stage.count / total) * 100) : 0)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Visual funnel pipeline */}
                <div className="overflow-hidden rounded-xl border border-border bg-white p-6 shadow-sm">
                  <h2 className="mb-1 text-sm font-semibold">{bt.funnelTitle}</h2>
                  <p className="mb-5 text-xs text-muted-foreground">
                    {bt.funnelSub}
                    {rejected > 0 && bt.rejectedCount(rejected)}
                  </p>
                  <div className="space-y-3">
                    {stageConfig.map((stage, index) => {
                      const pct = total > 0 ? Math.round((stage.count / total) * 100) : 0;
                      const prevCount = index === 0 ? total : stageConfig[index - 1].count;
                      const dropOff = prevCount - stage.count;
                      return (
                        <div key={stage.key}>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">{stage.label}</span>
                            <span className="text-muted-foreground">
                              {bt.creatorsCount(stage.count)}
                              {index > 0 && dropOff > 0 && <span className="ml-2 text-rose-500">{bt.droppedOff(dropOff)}</span>}
                            </span>
                          </div>
                          <div className="h-7 overflow-hidden rounded-lg bg-muted/50">
                            <div
                              className={cn('h-full rounded-lg transition-all duration-500', stage.barColor)}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Per-creator lifecycle table */}
                {realApplicants.length === 0 ? (
                  <Card className="p-12 text-center border border-border rounded-xl shadow-sm">
                    <p className="text-foreground font-medium">{bt.noRegistered}</p>
                  </Card>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-border bg-white shadow-sm">
                    <div className="border-b border-border px-5 py-3">
                      <h2 className="text-sm font-semibold">{bt.allByStage}</h2>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {realApplicants.map(applicant => {
                        const stage = stageOf(applicant);
                        const displayName = applicant.creatorName ?? applicant.email ?? 'Creator';
                        return (
                          <div key={applicant.userId} className="flex items-center gap-4 px-5 py-3.5">
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-primary">
                              {initials(displayName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
                              <p className="truncate text-xs text-muted-foreground">{applicant.email ?? ''}</p>
                            </div>
                            <div className="hidden text-xs text-muted-foreground md:block">{applicant.platform}</div>
                            <div className="hidden text-xs text-muted-foreground md:block">{applicant.createdAt ? new Date(applicant.createdAt).toLocaleDateString() : '—'}</div>
                            <span className={cn('inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-semibold', stageBadgeStyle[stage])}>
                              {stageBadgeLabel[stage]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {activeTab === 'submissions' && (
            <div className="space-y-4">
              {reviewError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{reviewError}</p>}
              {submissions.length === 0 ? (
                <Card className="p-12 text-center border border-border rounded-xl shadow-sm">
                  <p className="text-foreground font-medium">{bt.noSubmissionsYet}</p>
                  <p className="text-muted-foreground text-sm">{bt.newLinksAppear}</p>
                </Card>
              ) : submissions.map(submission => {
                const creator = creators.find(item => item.id === submission.creatorId);
                const campaign = campaigns.find(item => item.id === submission.campaignId);
                const draft = getDraft(submission.id);
                return (
                  <Card key={submission.id} className="border border-border rounded-xl shadow-sm overflow-hidden">
                    <div className="grid gap-5 p-5 lg:grid-cols-[1fr_400px]">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold">{submission.title}</h3>
                          <Badge variant="outline" className={cn('rounded-full', statusTone(submission.status))}>{statusText(submission.status)}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {creator?.name ?? 'Creator'} · {campaign?.title ?? 'Campaign'} · {submission.platform ?? 'Content'} · {new Date(submission.submissionDate ?? submission.submittedAt).toLocaleDateString()}
                        </p>
                        <Button asChild variant="outline" size="sm" className="mt-3 h-8 border-border bg-white text-xs">
                          <a href={submission.contentUrl ?? submission.link} target="_blank" rel="noreferrer">{bt.openLink}</a>
                        </Button>
                        {submission.notes && <p className="mt-3 text-sm text-muted-foreground">{submission.notes}</p>}
                        {(submission.staffFeedback || submission.reviewNotes) && (
                          <div className="mt-4 rounded-lg border border-border bg-muted/35 p-3 text-sm text-muted-foreground">
                            {submission.staffFeedback ?? submission.reviewNotes}
                          </div>
                        )}
                      </div>
                      <div className="space-y-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <MetricInput label={bt.mViews} value={draft.views} onChange={(value) => updateDraft(submission.id, 'views', value)} />
                          <MetricInput label={bt.mImpressions} value={draft.impressions} onChange={(value) => updateDraft(submission.id, 'impressions', value)} />
                          <MetricInput label={bt.mLikes} value={draft.likes} onChange={(value) => updateDraft(submission.id, 'likes', value)} />
                          <MetricInput label={bt.mComments} value={draft.comments} onChange={(value) => updateDraft(submission.id, 'comments', value)} />
                          <MetricInput label={bt.mShares} value={draft.shares} onChange={(value) => updateDraft(submission.id, 'shares', value)} />
                          <MetricInput label={bt.mSaves} value={draft.saves} onChange={(value) => updateDraft(submission.id, 'saves', value)} />
                          <MetricInput label={bt.mEngagement} value={draft.engagementRate} onChange={(value) => updateDraft(submission.id, 'engagementRate', value)} />
                          <MetricInput label={bt.mCpi} value={draft.cpiScore} onChange={(value) => updateDraft(submission.id, 'cpiScore', value)} />
                        </div>
                        <Textarea
                          value={draft.feedback}
                          onChange={(event) => updateDraft(submission.id, 'feedback', event.target.value)}
                          placeholder={bt.phFeedback}
                          className="min-h-20 bg-white"
                        />
                        <Textarea
                          value={draft.rejectedReason}
                          onChange={(event) => updateDraft(submission.id, 'rejectedReason', event.target.value)}
                          placeholder={bt.phRejectedReason}
                          className="min-h-16 bg-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" className="h-8 bg-primary text-xs" disabled={reviewingId !== null} onClick={() => void reviewWithDraft(submission, 'approved')}>{bt.approve}</Button>
                          <Button size="sm" variant="outline" className="h-8 border-border bg-white text-xs" disabled={reviewingId !== null} onClick={() => void reviewWithDraft(submission, 'needs_changes')}>{bt.requestChanges}</Button>
                          <Button size="sm" variant="outline" className="h-8 border-red-200 bg-red-50 text-xs text-red-700 hover:bg-red-100" disabled={reviewingId !== null} onClick={() => void reviewWithDraft(submission, 'rejected')}>{bt.reject}</Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {activeTab === 'performance' && (
            <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
              <Card className="border border-border rounded-xl shadow-sm overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="text-lg font-semibold">{bt.perfTitle}</h2>
                  <p className="text-sm text-muted-foreground">{bt.perfSub(`${month}/${year}`)}</p>
                </div>
                <div className="divide-y divide-border">
                  {monthlyPerformance.map(performance => {
                    const creator = creators.find(item => item.id === performance.creatorId);
                    return (
                      <div key={performance.id} className="grid gap-4 px-5 py-4 xl:grid-cols-[1fr_90px_90px_110px_110px] xl:items-center">
                        <div>
                          <p className="text-sm font-semibold">{creator?.name}</p>
                          <p className="text-xs text-muted-foreground">{brandRank(performance.currentRank)} · {bt.submittedCount(performance.totalContentSubmitted)}</p>
                        </div>
                        <AdminMetric label={bt.approved} value={performance.totalContentApproved} />
                        <AdminMetric label={bt.mViews} value={performance.totalViews.toLocaleString()} />
                        <AdminMetric label={bt.engagement} value={`${performance.averageEngagementRate}%`} />
                        <AdminMetric label={bt.hours} value={performance.scholarshipHoursEarned} />
                      </div>
                    );
                  })}
                </div>
              </Card>
              <div className="space-y-4">
                <Card className="p-5 border border-border rounded-xl shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">{bt.scholarshipHours}</p>
                      <p className="mt-2 text-3xl font-semibold">{totalHoursThisMonth}</p>
                    </div>
                    <GraduationCap className="size-5 text-primary" />
                  </div>
                </Card>
                <Card className="p-5 border border-border rounded-xl shadow-sm">
                  <h3 className="text-sm font-semibold">{bt.topPerforming}</h3>
                  <div className="mt-4 space-y-3">
                    {topPerformingCreators.map(performance => {
                      const creator = creators.find(item => item.id === performance.creatorId);
                      return (
                        <div key={performance.id} className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate">{creator?.name}</span>
                          <span className="font-semibold">{bt.viewsCount(performance.totalViews.toLocaleString())}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {activeTab === 'payouts' && isCampaignManager && <PayoutsPanel />}

          {activeTab === 'ranks' && (
            <div className="grid gap-4">
              {monthlyPerformance.map(performance => {
                const creator = creators.find(item => item.id === performance.creatorId);
                return (
                  <Card key={performance.id} className="p-5 border border-border rounded-xl shadow-sm">
                    <div className="grid gap-4 lg:grid-cols-[1fr_360px_140px] lg:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold">{creator?.name}</h3>
                          <RankBadge rank={brandRank(performance.currentRank)} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{getNextRankRequirement(performance.currentRank as CreatorRank)}</p>
                      </div>
                      <div>
                        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                          <span>{performance.nextRank ? bt.nextRank(performance.nextRank) : bt.highestRank}</span>
                          <span>{performance.rankProgressPercentage}%</span>
                        </div>
                        <Progress value={performance.rankProgressPercentage} />
                      </div>
                      <div className="text-sm lg:text-right">
                        <p className="font-semibold">{bt.hoursCount(getTotalScholarshipHours(performance.creatorId, submissions))}</p>
                        <p className="text-xs text-muted-foreground">{bt.totalEarned}</p>
                      </div>
                    </div>
                  </Card>
                );
              })}
              {closeToNextRank.length > 0 && (
                <Card className="p-5 border border-border rounded-xl shadow-sm">
                  <h3 className="text-sm font-semibold">{bt.closeToNextRank}</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {closeToNextRank.map(performance => {
                      const creator = creators.find(item => item.id === performance.creatorId);
                      return <Badge key={performance.id} variant="secondary" className="rounded-full">{creator?.name} · {performance.rankProgressPercentage}%</Badge>;
                    })}
                  </div>
                </Card>
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  );
}

function MetricInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1">
      <span className="text-[11px] font-semibold text-muted-foreground">{label}</span>
      <Input value={value} onChange={(event) => onChange(event.target.value)} inputMode="decimal" className="h-9 bg-white" />
    </label>
  );
}

function AdminMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase text-muted-foreground xl:hidden">{label}</p>
      <p className="text-sm font-semibold">{value}</p>
    </div>
  );
}

function toOptionalNumber(value: string) {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
