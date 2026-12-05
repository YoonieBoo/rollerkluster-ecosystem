'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Sidebar } from '@/components/sidebar';
import { useApp } from '@/lib/app-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useUiStore } from '@/lib/ui-store';
import { buildCurrentCreator } from '@/lib/current-creator';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { formatBaht, useT } from '@/lib/language-context';
import type { Engagement } from '@/lib/mock-data';

type InboxItem = {
  id: string;
  title: string;
  meta: string;
  tone: 'warning' | 'info' | 'success';
  href?: string;
  onClick?: () => void;
};

export default function NotificationsPage() {
  const { activeRole } = useUiStore();
  return activeRole === 'creator' ? <CreatorInvites /> : <BrandInbox />;
}

function CreatorInvites() {
  const t = useT();
  const { campaigns, creatorEngagements, updateEngagementStatus } = useCurrentCreator();
  const [updating, setUpdating] = useState<{ id: string; status: Engagement['status'] } | null>(null);
  const [error, setError] = useState('');

  // Answered invites move to the Campaigns tab, so this page only lists the
  // ones still waiting for a reply.
  const pendingInvites = creatorEngagements.filter(engagement => engagement.status === 'matched' || engagement.status === 'in_discussion');

  const reply = async (engagementId: string, status: Engagement['status']) => {
    setError('');
    setUpdating({ id: engagementId, status });
    try {
      await updateEngagementStatus(engagementId, status);
    } catch (replyError) {
      setError(replyError instanceof Error ? replyError.message : 'Could not update invitation status.');
    } finally {
      setUpdating(null);
    }
  };

  const renderRow = (engagement: Engagement) => {
    const campaign = campaigns.find(item => item.id === engagement.campaignId);
    const busy = updating?.id === engagement.id;
    return (
      <div key={engagement.id} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" aria-label={t.unread} />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t.invitedYou(campaign?.title ?? t.navCampaigns)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {campaign?.brand ?? ''}
              {campaign?.brand ? ' · ' : ''}
              {engagement.fee !== undefined ? `${t.feeLabel} ${formatBaht(engagement.fee)}` : t.feeNotSet}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="border-border bg-white">
            <Link href={`/campaigns/${engagement.campaignId}`}>{t.viewBrief}</Link>
          </Button>
          <Button variant="outline" size="sm" className="border-border bg-white" disabled={Boolean(updating)} onClick={() => void reply(engagement.id, 'declined')}>
            {busy && updating?.status === 'declined' ? t.declining : t.decline}
          </Button>
          <Button size="sm" className="bg-primary text-white" disabled={Boolean(updating)} onClick={() => void reply(engagement.id, 'accepted')}>
            {busy && updating?.status === 'accepted' ? t.accepting : t.accept}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[1100px]">
          <header className="page-header">
            <div>
              <p className="section-label">{t.invitesEyebrow}</p>
              <h1 className="page-title mt-2">{t.invites}</h1>
              <p className="page-description">{t.invitesSub}</p>
            </div>
          </header>

          {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

          <div className="panel overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-semibold">{t.pendingInvites}</h2>
              <Badge variant="secondary" className="rounded-full">{t.invitesCount(pendingInvites.length)}</Badge>
            </div>
            <div className="divide-y divide-border">
              {pendingInvites.map(engagement => renderRow(engagement))}
              {pendingInvites.length === 0 && (
                <div className="px-5 py-10 text-center text-sm text-muted-foreground">{t.noInvites}</div>
              )}
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}

function BrandInbox() {
  const { creators, campaigns, engagements } = useApp();
  const { activeRole, creatorAvatarUrl, creatorProfile, sessionEmail, sessionUser } = useUiStore();
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();

    try {
      return new Set(JSON.parse(window.localStorage.getItem('rollerkluster-read-notifications') ?? '[]'));
    } catch {
      return new Set();
    }
  });
  const pending = creators.filter(c => c.approvalStatus === 'pending');
  const openCampaigns = campaigns.filter(c => c.status !== 'completed');
  const latest = engagements.filter(e => e.status !== 'requested').slice().reverse();
  const demoCreator = creators.find(c => c.id === 'creator-1') ?? creators.find(c => c.approvalStatus === 'approved') ?? creators[0];
  const creator = buildCurrentCreator({ demoCreator, creatorProfile, sessionUser, sessionEmail, avatarUrl: creatorAvatarUrl });
  const creatorEngagements = engagements.filter(engagement => engagement.creatorId === creator?.id);

  const markRead = (id: string) => {
    setReadIds(current => {
      const next = new Set(current).add(id);
      window.localStorage.setItem('rollerkluster-read-notifications', JSON.stringify([...next]));
      return next;
    });
  };

  const brandNotifications: InboxItem[] = [
    ...engagements.filter(e => e.status === 'requested').map(e => {
      const requester = creators.find(c => c.id === e.creatorId);
      const campaign = campaigns.find(c => c.id === e.campaignId);
      return {
        id: `join-request-${e.id}`,
        title: `${requester?.name ?? 'A creator'} asked to join ${campaign?.title ?? 'your campaign'}`,
        meta: 'Accept or reject on the campaign page',
        tone: 'warning' as const,
        href: `/campaigns/${e.campaignId}`,
      };
    }),
    ...pending.map(c => ({
      id: `creator-application-${c.id}`,
      title: `${c.name} has a creator application`,
      meta: `${c.niche} capability profile`,
      tone: 'warning' as const,
      href: '/admin',
    })),
    ...openCampaigns.map(c => ({
      id: `campaign-match-${c.id}`,
      title: `${c.title} needs campaign match review`,
      meta: `${c.brand} · ${c.status.replace('_', ' ')}`,
      tone: 'info' as const,
      href: `/campaigns/${c.id}`,
    })),
    ...latest.map(e => ({
      id: `engagement-${e.id}`,
      title: `Collaboration status changed to ${e.status.replace('_', ' ')}`,
      meta: e.matchScore > 0 ? `${e.matchScore}% creator fit score` : 'Creator join request',
      tone: 'success' as const,
      href: `/campaigns/${e.campaignId}`,
    })),
  ].slice(0, 12);

  const creatorNotifications: InboxItem[] = [
    ...creatorEngagements
      .filter(engagement => engagement.status === 'matched' || engagement.status === 'in_discussion' || engagement.status === 'accepted')
      .map(engagement => {
        const campaign = campaigns.find(campaign => campaign.id === engagement.campaignId);
        const campaignTitle = campaign?.title ?? 'A campaign';
        return {
          id: `invitation-${engagement.id}`,
          title: `${campaignTitle} invited you to participate.`,
          meta: campaign?.brand ?? 'Brand',
          tone: 'info' as const,
          href: `/campaigns/${engagement.campaignId}`,
        };
      }),
  ].slice(0, 12);

  const notifications = activeRole === 'creator' ? creatorNotifications : brandNotifications;
  const heading = activeRole === 'creator' ? 'Invites' : 'Brand Inbox';
  const eyebrow = activeRole === 'creator' ? 'Creator invitations' : 'Brand alerts';
  const subtitle = activeRole === 'creator'
    ? 'Campaign invitations from brands and campaign owners.'
    : 'Creator applications, campaign match movement, and collaboration status changes.';

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[1100px]">
          <header className="page-header">
            <div>
              <p className="section-label">{eyebrow}</p>
              <h1 className="page-title mt-2">{heading}</h1>
              <p className="page-description">{subtitle}</p>
            </div>
          </header>

          <div className="panel overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-semibold">Today</h2>
              <Badge variant="secondary" className="rounded-full">{notifications.length} {activeRole === 'creator' ? 'invites' : 'updates'}</Badge>
            </div>
            <div className="divide-y divide-border">
              {notifications.map((item) => (
                <InboxRow
                  key={item.id}
                  item={item}
                  read={readIds.has(item.id)}
                  onRead={() => markRead(item.id)}
                />
              ))}
              {notifications.length === 0 && (
                <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                  {activeRole === 'creator' ? 'No campaign invitations right now.' : 'No messages right now.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function InboxRow({ item, read, onRead }: { item: InboxItem; read: boolean; onRead: () => void }) {
  const className = [
    'flex w-full cursor-pointer items-center gap-4 px-5 py-4 text-left transition hover:bg-muted/45',
    read ? 'bg-muted/20 text-muted-foreground' : 'bg-white text-foreground',
  ].join(' ');
  const content = (
    <>
      {!read && <span className="size-2.5 shrink-0 rounded-full bg-primary" />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{item.title}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{item.meta}</span>
      </span>
      {!read && <span className="text-xs font-semibold text-primary">Unread</span>}
    </>
  );

  if (item.href) {
    return (
      <Link href={item.href} onClick={onRead} className={className}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        onRead();
        item.onClick?.();
      }}
      className={className}
    >
      {content}
    </button>
  );
}
