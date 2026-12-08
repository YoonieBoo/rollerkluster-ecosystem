// Shared by the metrics and review routes (server-only).

export const METRIC_FIELDS = ['views', 'likes', 'comments', 'shares', 'saves'] as const;
export type MetricField = (typeof METRIC_FIELDS)[number];

/** Numbers fetched from the platform; manual edits must not overwrite them. */
export const AUTO_SOURCES = ['instagram', 'tiktok'];

/** A whole number 0 … 1,000,000,000, or null (left empty); undefined = not sent / invalid. */
export function parseMetric(value: unknown): number | null | undefined {
  if (value === null || value === '') return null;
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000) return undefined;
  return Math.round(number);
}

export function engagementRate(m: Partial<Record<MetricField, number | null>>) {
  const views = m.views ?? 0;
  if (views <= 0) return null;
  const interactions = (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0);
  return Math.round((interactions / views) * 10000) / 100;
}
