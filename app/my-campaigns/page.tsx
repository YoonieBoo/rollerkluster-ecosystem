'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Sidebar } from '@/components/sidebar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { formatBaht, useCategoryLabel, useStatusText, useT } from '@/lib/language-context';
import { statusTone } from '@/lib/platform-utils';
import { cn } from '@/lib/utils';
import type { Campaign, Engagement } from '@/lib/mock-data';

export default function CreatorCampaignsPage() {
  const t = useT();
  const statusText = useStatusText();
  const { campaigns, creatorEngagements, requestToJoinCampaign, updateEngagementStatus } = useCurrentCreator();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const engagementFor = (campaignId: string) => creatorEngagements.find(engagement => engagement.campaignId === campaignId);
  const withCampaign = (engagements: Engagement[]) => engagements
    .map(engagement => ({ engagement, campaign: campaigns.find(campaign => campaign.id === engagement.campaignId) }))
    .filter((item): item is { engagement: Engagement; campaign: Campaign } => Boolean(item.campaign));

  const active = withCampaign(creatorEngagements.filter(e => e.status === 'accepted' || e.status === 'active'));
  const requests = withCampaign(creatorEngagements.filter(e => e.status === 'requested'));
  const completed = withCampaign(creatorEngagements.filter(e => e.status === 'completed'));
  const pendingInviteCount = creatorEngagements.filter(e => e.status === 'matched' || e.status === 'in_discussion').length;
  // Open = taking part is still possible and the creator has no live engagement
  // with it (a declined one can be requested again).
  const openCampaigns = campaigns.filter(campaign => {
    if (campaign.status !== 'open' && campaign.status !== 'in_progress') return false;
    const engagement = engagementFor(campaign.id);
    return !engagement || engagement.status === 'declined';
  });

  const run = async (id: string, action: () => Promise<void>, successText?: string) => {
    setMessage(null);
    setBusyId(id);
    try {
      await action();
      if (successText) setMessage({ tone: 'success', text: successText });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Something went wrong.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[1100px]">
          <header className="page-header">
            <div>
              <p className="section-label">{t.myCampaignsEyebrow}</p>
              <h1 className="page-title mt-2">{t.navCampaigns}</h1>
              <p className="page-description">{t.myCampaignsSub}</p>
            </div>
          </header>

          {pendingInviteCount > 0 && (
            <Link href="/notifications" className="mb-6 flex items-center justify-between gap-3 rounded-[12px] border border-primary/20 bg-primary/5 px-5 py-3 text-sm font-semibold text-primary">
              <span>{t.pendingInvitesBanner(pendingInviteCount)}</span>
              <span>{t.viewInvites} →</span>
            </Link>
          )}

          {message && (
            <p className={cn(
              'mb-6 rounded-lg border px-3 py-2 text-sm font-medium',
              message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-primary/20 bg-primary/10 text-primary',
            )}>
              {message.text}
            </p>
          )}

          <div className="space-y-6">
            <Section title={t.activeCampaigns} empty={t.noActiveCampaigns} count={active.length}>
              {active.map(({ engagement, campaign }) => (
                <CampaignRow key={engagement.id} campaign={campaign} deadlineLabel={t.deadline}>
                  {engagement.fee !== undefined && <span className="text-sm font-semibold">{formatBaht(engagement.fee)}</span>}
                  <Badge variant="outline" className={cn('rounded-full', statusTone(engagement.status))}>{statusText(engagement.status)}</Badge>
                </CampaignRow>
              ))}
            </Section>

            {requests.length > 0 && (
              <Section title={t.myRequests} count={requests.length}>
                {requests.map(({ engagement, campaign }) => (
                  <CampaignRow key={engagement.id} campaign={campaign} deadlineLabel={t.deadline} note={t.requestWaiting}>
                    <Badge variant="outline" className={cn('rounded-full', statusTone('requested'))}>{statusText('requested')}</Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-border bg-white"
                      disabled={busyId !== null}
                      onClick={() => void run(engagement.id, () => updateEngagementStatus(engagement.id, 'declined'))}
                    >
                      {t.withdraw}
                    </Button>
                  </CampaignRow>
                ))}
              </Section>
            )}

            <Section title={t.openCampaigns} subtitle={t.openCampaignsSub} empty={t.noOpenCampaigns} count={openCampaigns.length}>
              {openCampaigns.map(campaign => {
                const previous = engagementFor(campaign.id);
                return (
                  <CampaignRow key={campaign.id} campaign={campaign} deadlineLabel={t.deadline} showNiches>
                    {campaign.briefReady === false && (
                      <Badge variant="outline" className="rounded-full border-amber-200 bg-amber-50 text-amber-700">{t.briefComingSoon}</Badge>
                    )}
                    <Button
                      size="sm"
                      className="bg-primary text-white"
                      disabled={busyId !== null}
                      onClick={() => void run(campaign.id, () => requestToJoinCampaign(campaign.id), t.requestSent)}
                    >
                      {busyId === campaign.id ? t.requesting : previous ? t.requestAgain : t.requestToJoin}
                    </Button>
                  </CampaignRow>
                );
              })}
            </Section>

            {completed.length > 0 && (
              <Section title={t.completedCampaigns} count={completed.length}>
                {completed.map(({ engagement, campaign }) => (
                  <CampaignRow key={engagement.id} campaign={campaign} deadlineLabel={t.deadline}>
                    {engagement.fee !== undefined && <span className="text-sm font-semibold">{formatBaht(engagement.fee)}</span>}
                    <Badge variant="outline" className={cn('rounded-full', statusTone('completed'))}>{statusText('completed')}</Badge>
                  </CampaignRow>
                ))}
              </Section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function Section({
  title,
  subtitle,
  empty,
  count,
  children,
}: {
  title: string;
  subtitle?: string;
  empty?: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="panel overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 className="section-heading">{title}</h2>
          {subtitle && <p className="section-subtitle">{subtitle}</p>}
        </div>
        <Badge variant="secondary" className="rounded-full">{count}</Badge>
      </div>
      <div className="divide-y divide-border">
        {count === 0 && empty ? <div className="px-5 py-8 text-sm text-muted-foreground">{empty}</div> : children}
      </div>
    </section>
  );
}

function CampaignRow({
  campaign,
  deadlineLabel,
  note,
  showNiches = false,
  children,
}: {
  campaign: Campaign;
  deadlineLabel: string;
  note?: string;
  showNiches?: boolean;
  children: React.ReactNode;
}) {
  const categoryLabel = useCategoryLabel();
  return (
    <div className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
      <Link href={`/campaigns/${campaign.id}`} className="min-w-0 hover:underline-offset-2">
        <p className="truncate text-sm font-semibold hover:underline">{campaign.title}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {campaign.brand} · {deadlineLabel} {new Date(campaign.endDate).toLocaleDateString()}
        </p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
        {showNiches && campaign.targetNiches.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {campaign.targetNiches.map(niche => <Badge key={niche} variant="secondary" className="rounded-full">{categoryLabel(niche)}</Badge>)}
          </div>
        )}
      </Link>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
