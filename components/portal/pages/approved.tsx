'use client';

import { useRef, useState } from 'react';
import { postApi } from '@/lib/api-client';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal } from '@/lib/portal/use-portal';
import { useLeaderboard, useMediaKit } from '@/lib/portal/queries';
import { splitTax } from '@/lib/portal/tax';
import type { Submission } from '@/lib/mock-data';
import { ConnectAccountsPrompt } from '@/components/connect-accounts-prompt';
import { CreatorShell } from '../shell';
import { ApprovedIcon, CheckIcon, SearchIcon, VideoIcon } from '../icons';
import { ExternalLink } from '../modals';
import { KpiCard, Modal, Notice, Pill, baht, compactNumber, cx, formatDay, useToast } from '../ui';

const METRIC_KEYS = ['views', 'likes', 'comments', 'shares', 'saves'] as const;
type MetricKey = (typeof METRIC_KEYS)[number];
const AUTO_SOURCES = ['instagram', 'tiktok'];

export const PLATFORM_GRADIENT: Record<string, string> = {
  TikTok: 'linear-gradient(135deg,#2563eb,#1e3a8a)',
  Instagram: 'linear-gradient(135deg,#c2410c,#7c2d12)',
  Facebook: 'linear-gradient(135deg,#1d4ed8,#312e81)',
  YouTube: 'linear-gradient(135deg,#059669,#064e3b)',
};
export const FALLBACK_GRADIENT = 'linear-gradient(135deg,#7457E6,#3B2A9E)';

export function CreatorApproved() {
  const L = useL();
  const { lang } = useLanguage();
  const portal = usePortal();
  const { data: board } = useLeaderboard();
  // Player links / covers come with the media kit (same as the Profile portfolio).
  const { data: kitData } = useMediaKit();
  const mediaById = new Map((kitData?.kit?.posts ?? []).map(post => [post.id, post]));
  const [platform, setPlatform] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const approved = portal.mySubmissions
    .filter(submission => submission.status === 'approved')
    .sort((a, b) => new Date(b.approvedAt ?? b.reviewedAt ?? b.submittedAt).getTime() - new Date(a.approvedAt ?? a.reviewedAt ?? a.submittedAt).getTime());
  const platforms = ['all', ...Array.from(new Set(approved.map(item => item.platform).filter((item): item is NonNullable<Submission['platform']> => Boolean(item))))];
  const q = query.trim().toLowerCase();
  const list = approved.filter(item => {
    const campaign = portal.campaignById.get(item.campaignId);
    return (platform === 'all' || item.platform === platform)
      && (!q || (campaign?.brand ?? '').toLowerCase().includes(q) || (campaign?.title ?? '').toLowerCase().includes(q));
  });
  const totalViews = approved.reduce((sum, item) => sum + (item.views ?? 0), 0);
  const thisMonth = approved.filter(item => {
    const date = new Date(item.approvedAt ?? item.reviewedAt ?? item.submittedAt);
    const now = new Date();
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  }).length;
  const quality = board?.me?.parts.quality;
  const selected = approved.find(item => item.id === selectedId) ?? null;

  return (
    <CreatorShell page="approved">
      <ConnectAccountsPrompt />

      <div className="kpi-v2-grid-3" style={{ marginBottom: 18 }}>
        <KpiCard
          label={L('ผลงานที่อนุมัติแล้ว', 'Approved Works')}
          icon={<ApprovedIcon size={16} />}
          value={approved.length}
          trend={thisMonth > 0 ? { value: L(`+${thisMonth} เดือนนี้`, `+${thisMonth} this mo`), tone: 'up' } : null}
          sub={L('ผลงานที่ผ่านการตรวจจากแบรนด์', 'Content the brands approved')}
        />
        <KpiCard
          label={L('อัตราผ่านรอบแรก', 'First-Pass Rate')}
          icon={<CheckIcon size={16} />}
          value={typeof quality === 'number' ? `${Math.round(quality * 100)}%` : '—'}
          sub={typeof quality === 'number' ? L('ผ่านโดยไม่ต้องแก้ไข', 'Approved without changes') : L('ยังไม่มีผลงานที่ตรวจแล้ว', 'Nothing reviewed yet')}
        />
        <KpiCard
          label={L('ยอดวิวรวมงานแบรนด์', 'Total Brand Views')}
          icon={<VideoIcon size={16} />}
          value={compactNumber(totalViews)}
          sub={L('จาก TikTok / Instagram หรือที่กรอกเอง', 'Synced from TikTok / Instagram or entered by you')}
        />
      </div>

      <div className="tab-bar">
        <div className="filter-pills">
          {platforms.map(item => (
            <button key={item} type="button" className={cx('f-pill', platform === item && 'active')} onClick={() => setPlatform(item)}>
              {item === 'all' ? L('ทั้งหมด', 'All') : item}
            </button>
          ))}
        </div>
        <div className="search-box">
          <SearchIcon />
          <input className="search-input" type="text" value={query} onChange={event => setQuery(event.target.value)} placeholder={L('ค้นหาแบรนด์หรือผลงาน...', 'Search brand or work...')} />
        </div>
      </div>

      <div className="appr-grid">
        {list.map(item => {
          const campaign = portal.campaignById.get(item.campaignId);
          const media = mediaById.get(item.id);
          return (
            <div key={item.id} className="appr-card">
              {media?.inlinePlayer && media.embedUrl ? (
                <>
                  <iframe
                    src={media.embedUrl}
                    title={`${campaign?.brand ?? ''} — ${campaign?.title ?? item.title}`}
                    loading="lazy"
                    className="appr-player"
                    allow="encrypted-media; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                  <div className="appr-head">
                    <div style={{ minWidth: 0 }}>
                      <div className="appr-head-brand">{campaign?.brand ?? ''}</div>
                      <div className="appr-head-title">{campaign?.title ?? item.title}</div>
                    </div>
                    <span className="pill" style={{ background: '#dcfce7', color: '#15803d', flexShrink: 0 }}>{L('อนุมัติแล้ว', 'Approved')}</span>
                  </div>
                </>
              ) : (
                <div
                  className="appr-cover"
                  style={{
                    background: media?.cover
                      ? `linear-gradient(180deg, rgba(0,0,0,0.25), rgba(0,0,0,0.65)), url("${media.cover}") center / cover no-repeat`
                      : PLATFORM_GRADIENT[item.platform ?? ''] ?? FALLBACK_GRADIENT,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>{item.platform ?? L('โพสต์', 'Post')}</span>
                    <span className="pill" style={{ background: '#dcfce7', color: '#15803d' }}>{L('อนุมัติแล้ว', 'Approved')}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, opacity: 0.85, fontWeight: 700 }}>{campaign?.brand ?? ''}</div>
                    <div style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.3 }}>{campaign?.title ?? item.title}</div>
                  </div>
                </div>
              )}
              <div className="appr-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--cp-muted)' }}>
                  <span>{L('ปิดงานเมื่อ', 'Closed')}: {formatDay(item.approvedAt ?? item.reviewedAt, lang)}</span>
                  <span>{item.contentType ?? ''}</span>
                </div>
                <div className="appr-stats">
                  <div><div className="v num">{compactNumber(item.views)}</div><div className="l">{L('วิว', 'Views')}</div></div>
                  <div><div className="v num">{compactNumber(item.likes)}</div><div className="l">{L('ไลก์', 'Likes')}</div></div>
                  <div><div className="v num" style={{ color: 'var(--brand)' }}>{item.engagementRate ? `${item.engagementRate}%` : '—'}</div><div className="l">ER</div></div>
                </div>
                <div className="switch-row" style={{ fontSize: 11.5 }}>
                  <span>
                    {item.metricsSource && item.metricsSyncedAt
                      ? `${sourceLabel(item.metricsSource, L)} · ${formatDay(item.metricsSyncedAt, lang)}`
                      : L('ยังไม่มีตัวเลขอัตโนมัติ', 'No synced numbers yet')}
                  </span>
                </div>
                <button type="button" className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={() => setSelectedId(item.id)}>
                  {L('ดูรายละเอียด & ใบเสร็จ', 'Details & Receipt')}
                </button>
              </div>
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="card" style={{ gridColumn: '1/-1', textAlign: 'center', color: 'var(--cp-muted)', padding: 36 }}>
            {approved.length === 0 ? L('ยังไม่มีผลงานที่อนุมัติ', 'No approved content yet') : L('ไม่พบผลงานที่ตรงกับการค้นหา', 'No matching work found')}
          </div>
        )}
      </div>

      <ApprovedDetails submission={selected} onClose={() => setSelectedId(null)} />
    </CreatorShell>
  );
}

function ApprovedDetails({ submission, onClose }: { submission: Submission | null; onClose: () => void }) {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const portal = usePortal();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<MetricKey, string>>({ views: '', likes: '', comments: '', shares: '', saves: '' });
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  if (!submission) return null;
  const campaign = portal.campaignById.get(submission.campaignId);
  const job = portal.jobs.find(item => item.campaign.id === submission.campaignId);
  const fee = job?.fee ?? 0;
  const { withholdingTax, net } = splitTax(fee);
  const url = submission.contentUrl ?? submission.link;
  const isAuto = AUTO_SOURCES.includes(submission.metricsSource ?? '');
  const labels: Record<MetricKey, string> = {
    views: L('วิว', 'Views'), likes: L('ไลก์', 'Likes'), comments: L('คอมเมนต์', 'Comments'), shares: L('แชร์', 'Shares'), saves: L('บันทึก', 'Saves'),
  };

  const startEdit = () => {
    setForm(Object.fromEntries(METRIC_KEYS.map(key => [key, typeof submission[key] === 'number' ? String(submission[key]) : ''])) as Record<MetricKey, string>);
    setError('');
    setEditing(true);
  };

  // Screenshot of the post's Insights → AI reads the numbers into the form;
  // the creator checks them and presses Save.
  const readScreenshot = async (file: File) => {
    setError('');
    setReading(true);
    try {
      const image = await shrinkImage(file);
      const { metrics } = await postApi<{ metrics: Record<MetricKey, number | null> }>('/api/submissions/metrics/screenshot', { submissionId: submission.id, image });
      setForm(current => {
        const next = { ...current };
        for (const key of METRIC_KEYS) if (typeof metrics[key] === 'number') next[key] = String(metrics[key]);
        return next;
      });
      toast(L('อ่านตัวเลขแล้ว ตรวจสอบแล้วกดบันทึก', 'Numbers filled in. Check them, then Save.'));
    } catch (readError) {
      const message = readError instanceof Error ? readError.message : '';
      setError(message.startsWith('No post numbers')
        ? L('ไม่พบตัวเลขของโพสต์ ใช้ภาพหน้าจอจากหน้าข้อมูลเชิงลึก (Insights) ของโพสต์', message)
        : message.startsWith('Could not read') || !message
          ? L('อ่านภาพไม่สำเร็จ ลองอีกครั้งหรือกรอกตัวเลขเอง', 'Could not read the screenshot. Try again, or type the numbers in.')
          : message);
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    setError('');
    const values = {} as Record<MetricKey, number | null>;
    for (const key of METRIC_KEYS) {
      const raw = form[key].replace(/[,\s]/g, '');
      if (raw === '') { values[key] = null; continue; }
      const number = Number(raw);
      if (!Number.isFinite(number) || number < 0) { setError(`${labels[key]}: 0, 1, 2…`); return; }
      values[key] = Math.round(number);
    }
    setSaving(true);
    try {
      await portal.saveSubmissionMetrics(submission.id, values);
      toast(L('บันทึกตัวเลขแล้ว', 'Numbers saved'));
      setEditing(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : L('บันทึกไม่สำเร็จ', 'Could not save.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => { setEditing(false); onClose(); }}
      title={(
        <div>
          <div style={{ fontSize: 12, color: 'var(--brand)', fontWeight: 700 }}>{campaign?.brand ?? ''}</div>
          <div className="modal-title">{campaign?.title ?? submission.title}</div>
        </div>
      )}
    >
      <div className="brief-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))' }}>
        {METRIC_KEYS.map(key => (
          <div key={key} className="brief-box"><div className="l">{labels[key]}</div><div className="v num">{typeof submission[key] === 'number' ? (submission[key] as number).toLocaleString('en-US') : '—'}</div></div>
        ))}
        <div className="brief-box"><div className="l">ER</div><div className="v num" style={{ color: 'var(--brand)' }}>{submission.engagementRate ? `${submission.engagementRate}%` : '—'}</div></div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14, fontSize: 12.5 }}>
        {submission.platform && <Pill tone="gray">{submission.platform}</Pill>}
        {url && <ExternalLink href={url}>{L('เปิดโพสต์', 'Open post')}</ExternalLink>}
        {submission.metricsSource && submission.metricsSyncedAt && (
          <span style={{ color: 'var(--cp-muted)' }}>
            {L('อัปเดตล่าสุด', 'Last updated')} {formatDay(submission.metricsSyncedAt, lang)}
          </span>
        )}
        {!isAuto && !editing && (
          <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={startEdit}>
            {METRIC_KEYS.some(key => typeof submission[key] === 'number') ? L('แก้ไขตัวเลข', 'Edit numbers') : L('กรอกตัวเลข', 'Add numbers')}
          </button>
        )}
      </div>

      {isAuto && (
        <Notice tone="info">{L('ตัวเลขของโพสต์นี้อัปเดตอัตโนมัติจากบัญชีที่เชื่อมไว้ทุกวัน', 'This post’s numbers update automatically every day from your connected account.')}</Notice>
      )}

      {editing && (
        <div style={{ padding: '4px 0', marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: 'var(--cp-muted)' }}>
              {L('กรอกตัวเลขจากหน้าสถิติของโพสต์ (เว้นว่างได้ถ้าไม่มี)', 'Copy the numbers from the post’s insights (leave blank if not shown).')}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readScreenshot(file); }} />
            <button type="button" className="btn btn-outline btn-sm" disabled={reading || saving} onClick={() => fileRef.current?.click()}>
              {reading ? L('กำลังอ่านภาพ…', 'Reading…') : L('อ่านจากภาพหน้าจอ', 'Fill from screenshot')}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(100px,1fr))', gap: 8 }}>
            {METRIC_KEYS.map(key => (
              <div key={key} className="field" style={{ marginBottom: 0 }}>
                <label htmlFor={`metric-${key}`}>{labels[key]}</label>
                <input id={`metric-${key}`} className="input" inputMode="numeric" value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />
              </div>
            ))}
          </div>
          {error && <div style={{ color: 'var(--red)', fontSize: 12, fontWeight: 600, marginTop: 8 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn btn-brand btn-sm" disabled={saving || reading} onClick={() => void save()}>{saving ? L('กำลังบันทึก…', 'Saving…') : L('บันทึก', 'Save')}</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => setEditing(false)}>{L('ยกเลิก', 'Cancel')}</button>
          </div>
        </div>
      )}

      <div style={{ padding: '4px 0' }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>{L('ใบเสร็จค่าตอบแทน', 'Fee Receipt')}</div>
        {fee > 0 ? (
          <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{L('ค่าตอบแทน', 'Fee')}</span><strong className="num">{baht(fee)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--cp-muted)' }}><span>{L('หัก ณ ที่จ่าย 3%', 'Withholding tax 3%')}</span><span className="num">−{baht(withholdingTax)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}><span>{L('รับสุทธิ', 'Net')}</span><strong className="num" style={{ color: 'var(--green-dark)' }}>{baht(net)}</strong></div>
            <div style={{ fontSize: 11.5, color: 'var(--cp-muted)' }}>
              {job?.engagement.status === 'completed' ? L('ยอดนี้อยู่ในยอดพร้อมถอนที่เมนูรายได้', 'This amount is in your withdrawable balance under Earnings.') : L('ยอดจะพร้อมถอนเมื่อแบรนด์ปิดงาน', 'Becomes withdrawable when the brand completes the job.')}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: 'var(--cp-muted)' }}>{L('แบรนด์ยังไม่ได้กำหนดค่าตอบแทนสำหรับงานนี้', 'The brand has not set a fee for this job yet.')}</div>
        )}
      </div>
    </Modal>
  );
}

/** Where a post's numbers came from. */
function sourceLabel(source: string | undefined, L: (th: string, en: string) => string) {
  if (source === 'tiktok') return L('จาก TikTok', 'From TikTok');
  if (source === 'instagram') return L('จาก Instagram', 'From Instagram');
  if (source === 'instagram_public') return L('ไลก์และคอมเมนต์จาก Instagram', 'Likes & comments from Instagram');
  if (source === 'reviewer') return L('กรอกโดยแบรนด์', 'Entered by reviewer');
  return L('กรอกโดยคุณ', 'Entered by you');
}

/** Shrink a screenshot to ≤1600px JPEG so it uploads quickly and stays under the size limit. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.88);
}
