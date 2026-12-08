'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  creators as initialCreators,
  campaigns as initialCampaigns,
  engagements as initialEngagements,
  submissions as initialSubmissions,
  trainingModules as initialTrainingModules,
  Creator,
  Campaign,
  Engagement,
  Submission,
  TrainingModule,
  CreatorEvaluation,
  calculateBadge,
} from './mock-data';
import {
  CreatorMonthlyPerformance,
  CreatorRankHistory,
  MonthlyCreatorReport,
  calculateCreatorRank,
  rankFromLegacyBadge,
  normalizeSubmissionStatus,
} from './creator-performance';
import {
  fetchCampaigns,
  fetchCreatorSubmissions,
  fetchEngagements,
  fetchSignedUpCreators,
  hasSupabaseConfig,
  insertCampaign,
  insertCreatorSubmission,
  reviewCreatorSubmission,
  saveSubmissionMetrics as saveSubmissionMetricsRequest,
} from './supabase-data';
import { getCreatorMonthlyPerformance } from './creator-performance-source';
import { supabase } from './supabase-client';
import { postApi } from './api-client';
import { useUiStore } from './ui-store';

interface AppContextType {
  creators: Creator[];
  campaigns: Campaign[];
  engagements: Engagement[];
  submissions: Submission[];
  /** Brand account that also manages RollerKluster campaigns (no brand owner). */
  isCampaignManager: boolean;
  /** Enter a post's numbers by hand (when it isn't synced from Instagram / TikTok). */
  saveSubmissionMetrics: (
    submissionId: string,
    metrics: { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null },
  ) => Promise<void>;
  trainingModules: TrainingModule[];
  monthlyReports: MonthlyCreatorReport[];
  rankHistory: CreatorRankHistory[];
  addCreator: (creator: Omit<Creator, 'id' | 'approvalStatus' | 'verified' | 'reputationScore' | 'completedEngagements' | 'contentQualityScore' | 'approvalRate' | 'evaluations' | 'joinedDate'>) => void;
  updateCreator: (creator: Creator) => void;
  addCampaign: (campaign: Omit<Campaign, 'id' | 'createdAt' | 'status' | 'brandOwnerId'> & { status?: Campaign['status'] }) => Promise<Campaign>;
  updateCampaign: (campaign: Campaign) => void;
  addEngagement: (engagement: Engagement) => void;
  createEngagement: (campaignId: string, creatorId: string, matchScore?: number, fee?: number) => Promise<void>;
  updateEngagement: (engagement: Engagement) => void;
  updateEngagementStatus: (engagementId: string, status: Engagement['status'], fee?: number | null) => Promise<void>;
  requestToJoinCampaign: (campaignId: string) => Promise<void>;
  approveCreator: (creatorId: string) => void;
  rejectCreator: (creatorId: string) => void;
  completeTrainingModule: (moduleId: string, creatorId: string) => void;
  addSubmission: (submission: Omit<Submission, 'id' | 'status' | 'submittedAt'> & { status?: Submission['status'] }) => Promise<Submission>;
  reviewSubmission: (submissionId: string, status: Submission['status'], reviewNotes?: string, updates?: Partial<Pick<Submission, 'views' | 'impressions' | 'likes' | 'comments' | 'shares' | 'saves' | 'engagementRate' | 'cpiScore' | 'staffFeedback' | 'rejectedReason'>>) => Promise<void>;
  addEvaluation: (creatorId: string, evaluation: CreatorEvaluation) => void;
  getMonthlyPerformance: (creatorId: string, month: number, year: number) => CreatorMonthlyPerformance | undefined;
  generateMonthlyReport: (creatorId: string, month: number, year: number) => MonthlyCreatorReport | undefined;
  getPendingApprovalsCount: () => number;
  getCampaignsNeedingMatchesCount: () => number;
  getEngagementsByStatus: (status: string) => Engagement[];
  getCreatorByIdSafe: (id: string) => Creator | undefined;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeRole, authHydrated, sessionUser } = useUiStore();
  // With a real database, start empty: the sample data in mock-data.ts is
  // only for running the app without Supabase. Starting with it meant real
  // users briefly saw (and could click) campaigns that don't exist.
  const useDemoData = !hasSupabaseConfig();
  const [creators, setCreators] = useState<Creator[]>(useDemoData ? initialCreators : []);
  const [campaigns, setCampaigns] = useState<Campaign[]>(useDemoData ? initialCampaigns : []);
  const [engagements, setEngagements] = useState<Engagement[]>(useDemoData ? initialEngagements : []);
  const [submissions, setSubmissions] = useState<Submission[]>(useDemoData ? initialSubmissions : []);
  const [trainingModules, setTrainingModules] = useState<TrainingModule[]>(initialTrainingModules);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyCreatorReport[]>([]);
  const [isCampaignManager, setIsCampaignManager] = useState(false);
  const [rankHistory, setRankHistory] = useState<CreatorRankHistory[]>([]);

  useEffect(() => {
    if (!hasSupabaseConfig() || !authHydrated) return;

    let mounted = true;
    const brandOwnerId = activeRole === 'admin' ? sessionUser?.id : undefined;
    if (activeRole === 'admin' && !brandOwnerId) {
      setCampaigns([]);
      return;
    }
    // Campaign managers (users.campaign_manager_type set) also look after the
    // campaigns created in RollerKluster, which have no brand owner.
    const managerTypePromise: Promise<string | null> = activeRole === 'admin' && supabase && brandOwnerId
      ? Promise.resolve(supabase.from('users').select('campaign_manager_type').eq('id', brandOwnerId).maybeSingle())
          .then(({ data }) => (typeof data?.campaign_manager_type === 'string' && data.campaign_manager_type.trim() ? data.campaign_manager_type : null))
          .catch(() => null)
      : Promise.resolve(null);
    // allSettled, not all: one failing query (e.g. an RLS error on the
    // creator directory) must not wipe out the others — previously it did,
    // which left creators with no invites at all.
    managerTypePromise.then(managerType => {
    if (!mounted) return;
    setIsCampaignManager(managerType !== null);
    return Promise.allSettled([fetchCreatorSubmissions(), fetchCampaigns(brandOwnerId, { includeUnowned: managerType !== null }), fetchSignedUpCreators(), fetchEngagements()])
      .then(([submissionsResult, campaignsResult, creatorsResult, engagementsResult]) => {
        if (!mounted) return;
        for (const result of [submissionsResult, campaignsResult, creatorsResult, engagementsResult]) {
          if (result.status === 'rejected') console.error(result.reason);
        }
        const remoteCampaigns = campaignsResult.status === 'fulfilled' ? campaignsResult.value : null;
        if (remoteCampaigns) setCampaigns(remoteCampaigns);
        const visibleCampaignIds = remoteCampaigns ? new Set(remoteCampaigns.map(campaign => campaign.id)) : null;
        const visibleToBrand = (campaignId: string) => !visibleCampaignIds || visibleCampaignIds.has(campaignId);
        if (submissionsResult.status === 'fulfilled') {
          setSubmissions(activeRole === 'admin'
            ? submissionsResult.value.filter(submission => visibleToBrand(submission.campaignId))
            : submissionsResult.value);
        }
        if (creatorsResult.status === 'fulfilled') {
          setCreators(current => mergeCreators(current, creatorsResult.value));
        }
        if (engagementsResult.status === 'fulfilled') {
          // Drop engagements whose campaign no longer exists (deleted in
          // RollerKluster) — for brands also those on other brands' campaigns.
          // Otherwise creators got invite badges for campaigns they cannot open.
          setEngagements(engagementsResult.value.filter(engagement => visibleToBrand(engagement.campaignId)));
        }
      });
    });

    return () => {
      mounted = false;
    };
  }, [activeRole, authHydrated, sessionUser?.id]);

  useEffect(() => {
    if (!supabase || !authHydrated || activeRole !== 'creator' || !sessionUser?.id) return;
    const creatorId = sessionUser.id;
    let mounted = true;
    void supabase
      .from('creator_training_completions')
      .select('module_id')
      .eq('creator_id', creatorId)
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          console.error('TRAINING COMPLETIONS LOAD FAILED', error);
          return;
        }
        const done = new Set((data ?? []).map(row => row.module_id as string));
        setTrainingModules(current => current.map(module => ({
          ...module,
          completedBy: done.has(module.id)
            ? Array.from(new Set([...module.completedBy, creatorId]))
            : module.completedBy.filter(id => id !== creatorId),
        })));
      });
    return () => {
      mounted = false;
    };
  }, [activeRole, authHydrated, sessionUser?.id]);

  const recalculateCreator = (creator: Creator): Creator => {
    const trainingCompletion = trainingModules.filter(module => module.completedBy.includes(creator.id)).length;
    const trainingScore = Math.round((trainingCompletion / Math.max(trainingModules.length, 1)) * 10);
    const baseScore = Math.round(
      creator.engagementRate * 4 +
      creator.contentQualityScore * 10 +
      creator.completedEngagements * 4 +
      trainingScore,
    );
    const reputationScore = Math.min(100, Math.max(20, baseScore));
    return {
      ...creator,
      reputationScore,
      badge: calculateBadge({ ...creator, reputationScore }),
    };
  };

  const addCreator: AppContextType['addCreator'] = (creator) => {
    const nextCreator: Creator = {
      ...creator,
      id: `creator-${Date.now()}`,
      approvalStatus: 'pending',
      verified: false,
      reputationScore: 40,
      completedEngagements: 0,
      contentQualityScore: 3.5,
      approvalRate: 0,
      evaluations: [],
      joinedDate: new Date().toISOString().slice(0, 10),
    };
    setCreators(current => [...current, nextCreator]);
  };

  const updateCreator = (updatedCreator: Creator) => {
    setCreators(current => current.map(c => (c.id === updatedCreator.id ? recalculateCreator(updatedCreator) : c)));
  };

  const addCampaign: AppContextType['addCampaign'] = async (campaign) => {
    const nextCampaign: Campaign = {
      ...campaign,
      id: `campaign-${Date.now()}`,
      brandOwnerId: sessionUser?.id,
      status: campaign.status ?? 'draft',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setCampaigns(current => [nextCampaign, ...current]);

    if (!supabase) return nextCampaign;
    if (!sessionUser?.id) throw new Error('You must be signed in before creating a campaign.');

    try {
      const savedCampaign = await insertCampaign(nextCampaign, sessionUser.id);
      setCampaigns(current => current.map(item => (item.id === nextCampaign.id ? savedCampaign : item)));
      return savedCampaign;
    } catch (error) {
      setCampaigns(current => current.filter(item => item.id !== nextCampaign.id));
      throw error;
    }
  };

  const updateCampaign = (updatedCampaign: Campaign) => {
    setCampaigns(current => current.map(c => (c.id === updatedCampaign.id ? updatedCampaign : c)));
  };

  const addEngagement = (engagement: Engagement) => {
    setEngagements(current => [...current, engagement]);
  };

  const createEngagement = async (campaignId: string, creatorId: string, matchScore = 82, fee?: number) => {
    setEngagements(current => {
      if (current.some(e => e.campaignId === campaignId && e.creatorId === creatorId)) return current;
      return [
        ...current,
        {
          id: `engagement-${Date.now()}`,
          campaignId,
          creatorId,
          matchScore,
          status: 'matched',
          fee,
          createdAt: new Date().toISOString().slice(0, 10),
        },
      ];
    });

    if (!supabase) return;

    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session?.access_token) {
      console.error('Failed to get Supabase session before sending invitation', sessionError);
      throw new Error(sessionError?.message ?? 'You must be signed in before sending invitations.');
    }

    const response = await fetch('/api/engagements/invite', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ campaignId, creatorId, matchScore, fee }),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error('Failed to persist engagement invitation', detail);
      throw new Error(detail || 'Failed to send campaign invitation.');
    }
  };

  const updateEngagement = (updatedEngagement: Engagement) => {
    setEngagements(
      current => current.map(e => (e.id === updatedEngagement.id ? updatedEngagement : e))
    );
  };

  const updateEngagementStatus = async (engagementId: string, status: Engagement['status'], fee?: number | null) => {
    const today = new Date().toISOString().slice(0, 10);
    setEngagements(current => current.map(engagement => {
      if (engagement.id !== engagementId) return engagement;
      return {
        ...engagement,
        status,
        fee: fee === undefined ? engagement.fee : fee ?? undefined,
        startDate: status === 'active' ? engagement.startDate ?? today : engagement.startDate,
        endDate: status === 'completed' ? engagement.endDate ?? today : engagement.endDate,
      };
    }));

    if (status === 'completed') {
      const engagement = engagements.find(e => e.id === engagementId);
      if (engagement) {
        setCreators(current => current.map(creator => {
          if (creator.id !== engagement.creatorId) return creator;
          return recalculateCreator({
            ...creator,
            completedEngagements: creator.completedEngagements + 1,
            approvalRate: Math.min(100, creator.approvalRate + 2),
          });
        }));
      }
    }

    if (!supabase) return;
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session?.access_token) {
      throw new Error(sessionError?.message ?? 'You must be signed in before updating invitations.');
    }

    const response = await fetch('/api/engagements/status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ engagementId, status, ...(fee !== undefined ? { fee } : {}) }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(detail || 'Failed to update invitation status.');
    }
  };

  const requestToJoinCampaign = async (campaignId: string) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error: sessionError } = await supabase.auth.getSession();
    const session = data.session;
    if (sessionError || !session?.access_token) {
      throw new Error(sessionError?.message ?? 'You must be signed in before requesting to join.');
    }

    const response = await fetch('/api/engagements/request', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ campaignId }),
    });
    const result = await response.json().catch(() => ({})) as { error?: string; engagementId?: string; status?: Engagement['status']; createdAt?: string };
    if (!response.ok || !result.engagementId) {
      throw new Error(result.error || 'Could not send your request.');
    }

    const engagementId = result.engagementId;
    const status = result.status ?? 'requested';
    setEngagements(current => {
      if (current.some(engagement => engagement.id === engagementId)) {
        return current.map(engagement => engagement.id === engagementId ? { ...engagement, status } : engagement);
      }
      return [
        { id: engagementId, campaignId, creatorId: session.user.id, matchScore: 0, status, createdAt: result.createdAt ?? new Date().toISOString() },
        ...current,
      ];
    });
  };

  const approveCreator = (creatorId: string) => {
    setCreators(current => current.map(creator => creator.id === creatorId
      ? recalculateCreator({ ...creator, approvalStatus: 'approved', verified: true, approvalRate: Math.max(creator.approvalRate, 85) })
      : creator,
    ));
  };

  const rejectCreator = (creatorId: string) => {
    setCreators(current => current.map(creator => creator.id === creatorId ? { ...creator, approvalStatus: 'rejected' } : creator));
  };

  const completeTrainingModule = (moduleId: string, creatorId: string) => {
    // Persist for real signed-in creators (table: creator_training_completions).
    // Best-effort: if the table isn't there yet, progress stays local.
    if (supabase && activeRole === 'creator' && sessionUser?.id === creatorId) {
      void supabase
        .from('creator_training_completions')
        .upsert({ creator_id: creatorId, module_id: moduleId }, { onConflict: 'creator_id,module_id', ignoreDuplicates: true })
        .then(({ error }) => {
          if (error) console.error('TRAINING COMPLETION SAVE FAILED', error);
        });
    }
    setTrainingModules(current => current.map(module => module.id === moduleId
      ? { ...module, completedBy: module.completedBy.includes(creatorId) ? module.completedBy : [...module.completedBy, creatorId] }
      : module,
    ));
    setCreators(current => current.map(creator => creator.id === creatorId
      ? recalculateCreator({ ...creator, trainingCompleted: Array.from(new Set([...creator.trainingCompleted, trainingModules.find(module => module.id === moduleId)?.title ?? moduleId])) })
      : creator,
    ));
  };

  const addSubmission: AppContextType['addSubmission'] = async (submission) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextSubmission: Submission = {
      ...submission,
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `submission-${Date.now()}`,
      title: submission.title || `${submission.platform ?? 'Content'} submission`,
      link: submission.link || submission.contentUrl || '',
      contentUrl: submission.contentUrl || submission.link,
      contentType: submission.contentType || submission.title || 'Content post',
      platform: submission.platform ?? 'Instagram',
      status: submission.status ?? 'pending_review',
      submittedAt: today,
      submissionDate: submission.submissionDate ?? today,
    };

    setSubmissions(current => [nextSubmission, ...current]);

    if (hasSupabaseConfig()) {
      try {
        const persistedSubmission = await insertCreatorSubmission(nextSubmission);
        setSubmissions(current => current.map(item => item.id === nextSubmission.id ? persistedSubmission : item));
        // If the creator has connected Instagram / TikTok, fetch this post's
        // numbers now rather than waiting for the daily update.
        void postApi('/api/social/refresh', {}).catch(() => undefined);
        return persistedSubmission;
      } catch (error) {
        setSubmissions(current => current.filter(item => item.id !== nextSubmission.id));
        console.error(error);
        throw error;
      }
    }

    return nextSubmission;
  };

  // Waits for the server: if the review is not saved, the screen goes back to
  // what it was and the caller gets the error to show. Approving also
  // completes the creator's engagement (server side), which is what moves the
  // fee into "Earned". Scholarship hours are worked out from the saved
  // approved submissions, so they survive a reload.
  const reviewSubmission: AppContextType['reviewSubmission'] = async (submissionId, status, reviewNotes, updates) => {
    const today = new Date().toISOString().slice(0, 10);
    const existingSubmission = submissions.find(item => item.id === submissionId);
    if (!existingSubmission) throw new Error('Submission not found.');
    const approved = normalizeSubmissionStatus(status) === 'approved';
    const reviewedSubmission: Submission = {
      ...existingSubmission,
      ...updates,
      status,
      reviewNotes,
      staffFeedback: updates?.staffFeedback ?? reviewNotes ?? existingSubmission.staffFeedback,
      reviewedAt: today,
      approvedAt: approved ? today : existingSubmission.approvedAt,
      rejectedReason: normalizeSubmissionStatus(status) === 'rejected' ? updates?.rejectedReason ?? reviewNotes : existingSubmission.rejectedReason,
    };

    const creator = creators.find(item => item.id === existingSubmission.creatorId);
    const previousRank = creator ? rankFromLegacyBadge(creator.badge) : undefined;
    const nextRank = approved && creator
      ? calculateCreatorRank(
          submissions
            .map(item => item.id === submissionId ? reviewedSubmission : item)
            .filter(item => item.creatorId === existingSubmission.creatorId),
          previousRank,
          creator,
        ).currentRank
      : undefined;

    setSubmissions(current => current.map(item => item.id === submissionId ? reviewedSubmission : item));

    if (hasSupabaseConfig()) {
      try {
        const result = await reviewCreatorSubmission(submissionId, reviewedSubmission, nextRank);
        setSubmissions(current => current.map(item => item.id === submissionId ? result.submission : item));
        if (result.engagementCompleted) {
          setEngagements(current => current.map(engagement =>
            engagement.campaignId === existingSubmission.campaignId
            && engagement.creatorId === existingSubmission.creatorId
            && (engagement.status === 'accepted' || engagement.status === 'active')
              ? { ...engagement, status: 'completed', endDate: engagement.endDate ?? today }
              : engagement,
          ));
        }
      } catch (error) {
        setSubmissions(current => current.map(item => item.id === submissionId ? existingSubmission : item));
        throw error;
      }
    } else if (approved && existingSubmission.engagementId) {
      // Demo mode only.
      void updateEngagementStatus(existingSubmission.engagementId, 'completed');
    }

    if (creator && previousRank && nextRank && previousRank !== nextRank) {
      setRankHistory(current => [
        {
          id: `rank-${creator.id}-${Date.now()}`,
          creatorId: creator.id,
          previousRank,
          newRank: nextRank,
          reason: 'Approved content moved creator rank progress.',
          changedAt: today,
        },
        ...current,
      ]);
    }
  };

  const saveSubmissionMetrics: AppContextType['saveSubmissionMetrics'] = async (submissionId, metrics) => {
    const saved = await saveSubmissionMetricsRequest(submissionId, metrics);
    setSubmissions(current => current.map(item => item.id === submissionId ? saved : item));
  };

  const getPendingApprovalsCount = () => {
    return creators.filter(c => c.approvalStatus === 'pending').length;
  };

  const getCampaignsNeedingMatchesCount = () => {
    return campaigns.filter(c => {
      const matches = engagements.filter(e => e.campaignId === c.id);
      return matches.length < 2 && c.status !== 'completed';
    }).length;
  };

  const getEngagementsByStatus = (status: string) => {
    return engagements.filter(e => e.status === status);
  };

  const addEvaluation = (creatorId: string, evaluation: CreatorEvaluation) => {
    const creator = creators.find(c => c.id === creatorId);
    if (creator) {
      const avgScore = (evaluation.contentQuality + evaluation.communication + evaluation.deadlineCompletion + evaluation.professionalism + evaluation.campaignFit) / 5;
      const updatedCreator = {
        ...creator,
        evaluations: [...creator.evaluations, evaluation],
        contentQualityScore: (creator.contentQualityScore * creator.completedEngagements + avgScore) / (creator.completedEngagements + 1),
      };
      updateCreator(updatedCreator);
    }
  };

  const getCreatorByIdSafe = (id: string) => {
    return creators.find(c => c.id === id);
  };

  const getMonthlyPerformance: AppContextType['getMonthlyPerformance'] = (creatorId, month, year) => {
    const creator = creators.find(item => item.id === creatorId);
    if (!creator) return undefined;
    return getCreatorMonthlyPerformance(creator, submissions, campaigns, month, year);
  };

  const generateMonthlyReport: AppContextType['generateMonthlyReport'] = (creatorId, month, year) => {
    const creator = creators.find(item => item.id === creatorId);
    if (!creator) return undefined;
    const performance = getCreatorMonthlyPerformance(creator, submissions, campaigns, month, year);
    const report: MonthlyCreatorReport = {
      id: `report-${creatorId}-${year}-${month}`,
      creatorId,
      month,
      year,
      generatedAt: new Date().toISOString(),
      performance,
    };
    setMonthlyReports(current => [report, ...current.filter(item => item.id !== report.id)]);
    return report;
  };

  return (
    <AppContext.Provider
      value={{
        creators,
        campaigns,
        engagements,
        submissions,
        isCampaignManager,
        saveSubmissionMetrics,
        trainingModules,
        monthlyReports,
        rankHistory,
        addCreator,
        updateCreator,
        addCampaign,
        updateCampaign,
        addEngagement,
        createEngagement,
        updateEngagement,
        updateEngagementStatus,
        requestToJoinCampaign,
        approveCreator,
        rejectCreator,
        completeTrainingModule,
        addSubmission,
        reviewSubmission,
        addEvaluation,
        getMonthlyPerformance,
        generateMonthlyReport,
        getPendingApprovalsCount,
        getCampaignsNeedingMatchesCount,
        getEngagementsByStatus,
        getCreatorByIdSafe,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

function mergeCreators(current: Creator[], remoteCreators: Creator[]) {
  if (remoteCreators.length === 0) return current;
  const remoteIds = new Set(remoteCreators.map(creator => creator.id));
  return [
    ...remoteCreators,
    ...current.filter(creator => !remoteIds.has(creator.id)),
  ];
}

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
};
