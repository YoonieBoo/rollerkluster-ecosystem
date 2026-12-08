'use client';

import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink } from 'lucide-react';
import { Sidebar } from '@/components/sidebar';
import { Badge } from '@/components/ui/badge';
import { useCurrentCreator } from '@/lib/use-current-creator';
import { useLanguage, useT } from '@/lib/language-context';
import type { Submission } from '@/lib/mock-data';

type Breakdown = { key: string; label: string; pieces: number; views: number; likes: number };

export default function ApprovedContentPage() {
  const t = useT();
  const { lang } = useLanguage();
  const { campaigns, creator, submissions } = useCurrentCreator();

  const approved = useMemo(
    () => (creator ? submissions.filter(s => s.creatorId === creator.id && s.status === 'approved') : [])
      .sort((a, b) => dateOf(b).getTime() - dateOf(a).getTime()),
    [creator, submissions],
  );

  const totalViews = approved.reduce((sum, s) => sum + (s.views ?? 0), 0);
  const totalLikes = approved.reduce((sum, s) => sum + (s.likes ?? 0), 0);
  const withRate = approved.filter(s => typeof s.engagementRate === 'number' && s.engagementRate > 0);
  const avgEngagement = withRate.length > 0
    ? Math.round((withRate.reduce((sum, s) => sum + (s.engagementRate ?? 0), 0) / withRate.length) * 10) / 10
    : 0;
  const hasMetrics = totalViews > 0 || totalLikes > 0;

  // Last 6 months, oldest first, so the chart reads left → right in time.
  const monthly = useMemo(() => {
    const locale = lang === 'th' ? 'th-TH' : 'en-US';
    const now = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const inMonth = approved.filter(s => {
        const d = dateOf(s);
        return d.getFullYear() === date.getFullYear() && d.getMonth() === date.getMonth();
      });
      return {
        month: date.toLocaleDateString(locale, { month: 'short' }),
        views: inMonth.reduce((sum, s) => sum + (s.views ?? 0), 0),
        pieces: inMonth.length,
      };
    });
  }, [approved, lang]);

  const byPlatform = breakdown(approved, s => s.platform ?? 'Other', key => key);
  const byCampaign = breakdown(approved, s => s.campaignId, key => campaigns.find(c => c.id === key)?.title ?? '—');

  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <div className="page-wrap max-w-[1100px]">
          <header className="page-header">
            <div>
              <p className="section-label">{t.approvedContentEyebrow}</p>
              <h1 className="page-title mt-2">{t.navApprovedContent}</h1>
              <p className="page-description">{t.approvedContentSub}</p>
            </div>
          </header>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label={t.totalApproved} value={approved.length.toLocaleString()} />
            <StatTile label={t.totalViews} value={totalViews.toLocaleString()} />
            <StatTile label={t.totalLikes} value={totalLikes.toLocaleString()} />
            <StatTile label={t.avgEngagement} value={`${avgEngagement}%`} />
          </div>

          {approved.length === 0 ? (
            <div className="panel mt-6 px-5 py-10 text-center text-sm text-muted-foreground">{t.noApprovedContent}</div>
          ) : (
            <>
              <section className="panel mt-6 overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="section-heading">{t.viewsByMonth}</h2>
                  <p className="section-subtitle">{hasMetrics ? t.viewsByMonthSub : t.noMetricsYet}</p>
                </div>
                <div className="h-[260px] px-2 py-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthly} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" />
                      <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} stroke="var(--muted-foreground)" allowDecimals={false} />
                      <Tooltip
                        cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
                        contentStyle={{ borderRadius: 10, border: '1px solid var(--border)', fontSize: 12 }}
                        formatter={(value: number, _name, item) => [`${value.toLocaleString()} · ${t.pieces(item.payload.pieces)}`, t.views]}
                      />
                      <Bar dataKey="views" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <BreakdownPanel title={t.byPlatform} rows={byPlatform} viewsLabel={t.views} likesLabel={t.likes} piecesLabel={t.pieces} />
                <BreakdownPanel title={t.byCampaign} rows={byCampaign} viewsLabel={t.views} likesLabel={t.likes} piecesLabel={t.pieces} />
              </div>

              <section className="panel mt-6 overflow-hidden">
                <div className="border-b border-border px-5 py-4">
                  <h2 className="section-heading">{t.navApprovedContent}</h2>
                </div>
                <div className="divide-y divide-border">
                  {approved.map(submission => {
                    const campaign = campaigns.find(c => c.id === submission.campaignId);
                    const url = submission.contentUrl ?? submission.link;
                    return (
                      <div key={submission.id} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold">{submission.title}</p>
                            {submission.platform && <Badge variant="secondary" className="rounded-full">{submission.platform}</Badge>}
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {campaign?.title ?? '—'} · {dateOf(submission).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span>{(submission.views ?? 0).toLocaleString()} {t.views}</span>
                          <span>{(submission.likes ?? 0).toLocaleString()} {t.likes}</span>
                          <span>{submission.engagementRate ?? 0}% ER</span>
                          {submission.metricsSource && submission.metricsSyncedAt && (
                            <span>{t.metricsFrom(submission.metricsSource === 'tiktok' ? 'TikTok' : 'Instagram', new Date(submission.metricsSyncedAt).toLocaleDateString())}</span>
                          )}
                          {url && (
                            <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary">
                              <ExternalLink className="size-3.5" />
                              {t.openLink}
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function dateOf(submission: Submission) {
  return new Date(submission.submissionDate ?? submission.submittedAt);
}

function breakdown(items: Submission[], keyOf: (s: Submission) => string, labelOf: (key: string) => string): Breakdown[] {
  const map = new Map<string, Breakdown>();
  for (const item of items) {
    const key = keyOf(item);
    const row = map.get(key) ?? { key, label: labelOf(key), pieces: 0, views: 0, likes: 0 };
    row.pieces += 1;
    row.views += item.views ?? 0;
    row.likes += item.likes ?? 0;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.views - a.views || b.pieces - a.pieces);
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-5">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}

function BreakdownPanel({
  title,
  rows,
  viewsLabel,
  likesLabel,
  piecesLabel,
}: {
  title: string;
  rows: Breakdown[];
  viewsLabel: string;
  likesLabel: string;
  piecesLabel: (n: number) => string;
}) {
  // Bars are scaled by piece count when no views have been recorded yet,
  // so the panel still says something before metrics come in.
  const useViews = rows.some(row => row.views > 0);
  const max = Math.max(1, ...rows.map(row => (useViews ? row.views : row.pieces)));
  return (
    <section className="panel overflow-hidden">
      <div className="border-b border-border px-5 py-4">
        <h2 className="section-heading">{title}</h2>
      </div>
      <div className="space-y-4 p-5">
        {rows.map(row => {
          const value = useViews ? row.views : row.pieces;
          return (
            <div key={row.key} title={`${row.views.toLocaleString()} ${viewsLabel} · ${row.likes.toLocaleString()} ${likesLabel}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-semibold">{row.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {piecesLabel(row.pieces)} · {row.views.toLocaleString()} {viewsLabel}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (value / max) * 100)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
