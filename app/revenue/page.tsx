'use client';

import Link from 'next/link';
import { Sidebar } from '@/components/sidebar';
import { Badge } from '@/components/ui/badge';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { formatBaht, useStatusText, useT } from '@/lib/language-context';
import { statusTone } from '@/lib/platform-utils';
import { cn } from '@/lib/utils';

// Revenue = the fee the brand set on each engagement.
//   Earned      → engagement completed
//   In progress → engagement accepted or active
export default function RevenuePage() {
  const t = useT();
  const statusText = useStatusText();
  const { campaigns, creatorEngagements } = useCurrentCreator();

  // Every campaign the creator is working on or finished, including ones the
  // brand has not set a fee for yet (shown as "Fee not set yet", not counted).
  const paid = creatorEngagements
    .filter(e => ['accepted', 'active', 'completed'].includes(e.status))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const missingFeeCount = paid.filter(e => e.fee === undefined).length;
  const earned = paid.filter(e => e.status === 'completed').reduce((sum, e) => sum + (e.fee ?? 0), 0);
  const inProgress = paid.filter(e => e.status !== 'completed').reduce((sum, e) => sum + (e.fee ?? 0), 0);

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[1100px]">
          <header className="page-header">
            <div>
              <p className="section-label">{t.revenueEyebrow}</p>
              <h1 className="page-title mt-2">{t.navRevenue}</h1>
              <p className="page-description">{t.revenueSub}</p>
            </div>
          </header>

          <div className="grid gap-3 md:grid-cols-3">
            <RevenueTile label={t.earned} detail={t.earnedSub} value={formatBaht(earned)} highlight />
            <RevenueTile label={t.inProgressRevenue} detail={t.inProgressRevenueSub} value={formatBaht(inProgress)} />
            <RevenueTile label={t.totalRevenue} detail={t.totalRevenueSub} value={formatBaht(earned + inProgress)} />
          </div>

          <section className="panel mt-6 overflow-hidden">
            <div className="border-b border-border px-5 py-4">
              <h2 className="section-heading">{t.byCampaign}</h2>
              <p className="section-subtitle">{t.revenueNote}</p>
              {missingFeeCount > 0 && <p className="mt-2 text-xs font-medium text-amber-700">{t.feeMissingNote(missingFeeCount)}</p>}
            </div>
            <div className="divide-y divide-border">
              {paid.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-muted-foreground">{t.noRevenue}</div>
              ) : paid.map(engagement => {
                const campaign = campaigns.find(c => c.id === engagement.campaignId);
                return (
                  <Link
                    key={engagement.id}
                    href={`/campaigns/${engagement.campaignId}`}
                    className="grid gap-3 px-5 py-4 transition hover:bg-muted/35 md:grid-cols-[1fr_auto_auto] md:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{campaign?.title ?? '—'}</p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{campaign?.brand ?? ''}</p>
                    </div>
                    <Badge variant="outline" className={cn('w-fit rounded-full', statusTone(engagement.status))}>{statusText(engagement.status)}</Badge>
                    {engagement.fee !== undefined
                      ? <p className="text-base font-semibold md:min-w-[120px] md:text-right">{formatBaht(engagement.fee)}</p>
                      : <p className="text-sm font-medium text-muted-foreground md:min-w-[120px] md:text-right">{t.feeNotSet}</p>}
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function RevenueTile({ label, detail, value, highlight = false }: { label: string; detail: string; value: string; highlight?: boolean }) {
  return (
    <div className={cn('panel p-5', highlight && 'border-primary/30 bg-primary/5')}>
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className={cn('mt-2 text-3xl font-semibold tracking-tight', highlight && 'text-primary')}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
