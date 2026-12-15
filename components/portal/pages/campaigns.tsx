'use client';

import { useMemo, useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal } from '@/lib/portal/use-portal';
import type { Campaign, Engagement } from '@/lib/mock-data';
import { CreatorShell } from '../shell';
import { BriefDetails } from '../modals';
import { CheckIcon, SearchIcon } from '../icons';
import { Modal, Notice, baht, cx, formatDay, initialsOf, useToast } from '../ui';

type Tab = 'open' | 'pending';
type Sort = 'due_soon' | 'due_late' | 'newest' | 'fee';

const PLATFORM_SHORT: Record<string, string> = { Instagram: 'IG', Facebook: 'FB', YouTube: 'YT', TikTok: 'TikTok' };
const short = (platform: string) => PLATFORM_SHORT[platform] ?? platform;
const PLATFORM_ORDER = ['Instagram', 'TikTok', 'Facebook', 'YouTube'];
const ordered = (platforms: string[]) => [...platforms].sort((a, b) => (PLATFORM_ORDER.indexOf(a) + 1 || 99) - (PLATFORM_ORDER.indexOf(b) + 1 || 99));
const dueOf = (campaign: Campaign) => campaign.deadline ?? campaign.endDate ?? '';

export function CreatorCampaigns() {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const portal = usePortal();
  const [tab, setTab] = useState<Tab>('open');
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState('all');
  const [brand, setBrand] = useState('all');
  const [sort, setSort] = useState<Sort>('due_soon');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const engagementFor = (campaignId: string) => portal.creatorEngagements.find(engagement => engagement.campaignId === campaignId);
  const open = portal.campaigns.filter(campaign => {
    if (campaign.status !== 'open' && campaign.status !== 'in_progress') return false;
    const engagement = engagementFor(campaign.id);
    return !engagement || engagement.status === 'declined';
  });
  const pending = portal.creatorEngagements
    .filter(engagement => engagement.status === 'requested')
    .map(engagement => portal.campaignById.get(engagement.campaignId))
    .filter((campaign): campaign is Campaign => Boolean(campaign));

  const source = tab === 'open' ? open : pending;
  const platforms = useMemo(() => Array.from(new Set(source.flatMap(campaign => campaign.targetPlatforms))).sort(), [source]);
  const brands = useMemo(() => Array.from(new Set(source.map(campaign => campaign.brand))).sort((a, b) => a.localeCompare(b)), [source]);

  const q = query.trim().toLowerCase();
  const list = source
    .filter(campaign => platform === 'all' || campaign.targetPlatforms.includes(platform))
    .filter(campaign => brand === 'all' || campaign.brand === brand)
    .filter(campaign => !q || campaign.brand.toLowerCase().includes(q) || campaign.title.toLowerCase().includes(q))
    .sort((a, b) => {
      if (sort === 'due_late') return dueOf(b).localeCompare(dueOf(a));
      if (sort === 'newest') return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      if (sort === 'fee') return (b.budget || 0) - (a.budget || 0);
      return dueOf(a).localeCompare(dueOf(b));
    });

  const selected = selectedId ? portal.campaignById.get(selectedId) ?? null : null;
  const selectedEngagement = selected ? engagementFor(selected.id) : undefined;

  const run = async (key: string, action: () => Promise<void>, success: string) => {
    setError('');
    setBusy(key);
    try {
      await action();
      toast(success);
      setSelectedId(null);
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : L('ทำรายการไม่สำเร็จ', 'Something went wrong.'));
    } finally {
      setBusy(null);
    }
  };
  const requestJoin = (campaign: Campaign) => run(campaign.id, () => portal.requestToJoinCampaign(campaign.id), L('ส่งคำขอเข้าร่วมแล้ว', 'Join request sent'));
  const withdraw = (engagement: Engagement) => run(engagement.id, () => portal.updateEngagementStatus(engagement.id, 'declined'), L('ยกเลิกคำขอแล้ว', 'Request withdrawn'));

  const switchTab = (next: Tab) => {
    setTab(next);
    setPlatform('all');
    setBrand('all');
  };

  return (
    <CreatorShell page="campaigns" headerTitle={false}>
      <h1 className="cmp-title">{L('แคมเปญ', 'Campaigns')}</h1>

      <div className="cmp-toolbar">
        <div className="seg-tabs">
          <button type="button" className={cx('seg-tab', tab === 'open' && 'active')} onClick={() => switchTab('open')}>
            {L('เปิดให้เข้าร่วม', 'Open to Join')} <span className="seg-count num">{open.length}</span>
          </button>
          <button type="button" className={cx('seg-tab', tab === 'pending' && 'active')} onClick={() => switchTab('pending')}>
            {L('รอพิจารณา', 'Under Review')} <span className="seg-count num">{pending.length}</span>
          </button>
        </div>
        <label className="cmp-select">
          <span className="sr-only">{L('แพลตฟอร์ม', 'Platform')}</span>
          <select value={platform} onChange={event => setPlatform(event.target.value)}>
            <option value="all">{L('แพลตฟอร์ม', 'Platform')}</option>
            {platforms.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="cmp-select">
          <span className="sr-only">{L('แบรนด์', 'Brand')}</span>
          <select value={brand} onChange={event => setBrand(event.target.value)}>
            <option value="all">{L('แบรนด์', 'Brand')}</option>
            {brands.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="cmp-select">
          <span className="sr-only">{L('เรียงตาม', 'Sort')}</span>
          <select value={sort} onChange={event => setSort(event.target.value as Sort)}>
            <option value="due_soon">{L('เรียง: ใกล้ครบกำหนด', 'Sort: Due soonest')}</option>
            <option value="due_late">{L('เรียง: ครบกำหนดช้าสุด', 'Sort: Due latest')}</option>
            <option value="newest">{L('เรียง: ใหม่ล่าสุด', 'Sort: Newest')}</option>
            <option value="fee">{L('เรียง: ค่าตอบแทนสูงสุด', 'Sort: Highest fee')}</option>
          </select>
        </label>
        <div className="search-box cmp-search">
          <SearchIcon />
          <input className="search-input" type="text" value={query} onChange={event => setQuery(event.target.value)} placeholder={L('ค้นหาชื่อแบรนด์หรือแคมเปญ...', 'Search brand or campaign...')} />
        </div>
      </div>

      {error && !selected && <Notice tone="error">{error}</Notice>}

      <div className="cmp-grid">
        {list.map(campaign => {
          const engagement = engagementFor(campaign.id);
          const ready = campaign.briefReady !== false;
          const isPending = engagement?.status === 'requested';
          return (
            <div key={campaign.id} className="cmp-card">
              <div className="cmp-head">
                <div className="brand-sq">{initialsOf(campaign.brand)}</div>
                <div className="cmp-brand">
                  <span>{campaign.brand}</span>
                  <span className="cmp-verified" title={L('แบรนด์ยืนยันตัวตน', 'Verified brand')}><CheckIcon size={11} /></span>
                </div>
                <div className="cmp-due">{L('ครบกำหนด', 'Due')} {formatDay(dueOf(campaign), lang)}</div>
              </div>
              <div className="cmp-flag">
                {!ready && <span className="pill pill-amber">{L('บรีฟกำลังมา', 'Brief coming soon')}</span>}
                {isPending && <span className="pill pill-blue">{L('รอแบรนด์พิจารณา', 'Pending review')}</span>}
              </div>
              <div className="cmp-name">{campaign.title}</div>
              {ready
                ? <p className="cmp-desc">{campaign.description}</p>
                : <p className="cmp-desc cmp-desc-soon">{L('บรีฟฉบับเต็มจะแชร์เร็ว ๆ นี้', 'Full brief will be shared soon.')}</p>}
              <div className="cmp-foot">
                <div>
                  <div className="cmp-chips">
                    {ordered(campaign.targetPlatforms).map(item => <span key={item} className="cmp-chip">{short(item)}</span>)}
                  </div>
                  <div className="cmp-fee">{campaign.budget ? baht(campaign.budget) : L('ค่าตอบแทนตามตกลง', 'Fee on agreement')}</div>
                </div>
                {isPending ? (
                  <button type="button" className="btn btn-outline cmp-btn" disabled={busy !== null} onClick={() => engagement && void withdraw(engagement)}>
                    {busy === engagement?.id ? L('กำลังยกเลิก…', 'Withdrawing…') : L('ยกเลิกคำขอ', 'Withdraw')}
                  </button>
                ) : ready ? (
                  <button type="button" className="btn btn-dark cmp-btn" onClick={() => { setError(''); setSelectedId(campaign.id); }}>
                    {L('ดูบรีฟ', 'View Brief')}
                  </button>
                ) : (
                  <button type="button" className="btn btn-dark cmp-btn" disabled={busy !== null} onClick={() => void requestJoin(campaign)}>
                    {busy === campaign.id ? L('กำลังส่ง…', 'Sending…') : L('ขอเข้าร่วม', 'Request to Join')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="card" style={{ gridColumn: '1/-1', textAlign: 'center', color: 'var(--cp-muted)', padding: 36 }}>
            {source.length === 0
              ? (tab === 'open' ? L('ยังไม่มีแคมเปญที่เปิดรับ', 'No open campaigns right now') : L('ไม่มีคำขอที่รอพิจารณา', 'No pending join requests'))
              : L('ไม่พบแคมเปญที่ตรงกับตัวกรอง', 'No campaigns match these filters')}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selected)}
        wide
        onClose={() => setSelectedId(null)}
        title={selected ? (
          <div>
            <div style={{ fontSize: 12, color: 'var(--brand)', fontWeight: 700 }}>{selected.brand}</div>
            <div className="modal-title">{selected.title}</div>
          </div>
        ) : ''}
      >
        {selected && (
          <>
            <BriefDetails campaign={selected} />
            {error && <Notice tone="error">{error}</Notice>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-outline" onClick={() => setSelectedId(null)}>{L('ปิด', 'Close')}</button>
              {selectedEngagement?.status === 'requested' ? (
                <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void withdraw(selectedEngagement)}>{L('ยกเลิกคำขอ', 'Withdraw Request')}</button>
              ) : !selectedEngagement || selectedEngagement.status === 'declined' ? (
                <button type="button" className="btn btn-dark" disabled={busy !== null} onClick={() => void requestJoin(selected)}>
                  {busy === selected.id ? L('กำลังส่ง…', 'Sending…') : L('ขอเข้าร่วม', 'Request to Join')}
                </button>
              ) : null}
            </div>
          </>
        )}
      </Modal>
    </CreatorShell>
  );
}
