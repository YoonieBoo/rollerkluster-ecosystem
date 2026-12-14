'use client';

import { useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal } from '@/lib/portal/use-portal';
import type { Campaign, Engagement } from '@/lib/mock-data';
import { CreatorShell } from '../shell';
import { BriefDetails } from '../modals';
import { CheckIcon, SearchIcon } from '../icons';
import { Modal, Notice, Pill, baht, cx, formatDay, initialsOf, useToast } from '../ui';

type Tab = 'open' | 'pending';

export function CreatorCampaigns() {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const portal = usePortal();
  const [tab, setTab] = useState<Tab>('open');
  const [query, setQuery] = useState('');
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
    .map(engagement => ({ engagement, campaign: portal.campaignById.get(engagement.campaignId) }))
    .filter((item): item is { engagement: Engagement; campaign: Campaign } => Boolean(item.campaign));

  const q = query.trim().toLowerCase();
  const matches = (campaign: Campaign) => !q || campaign.brand.toLowerCase().includes(q) || campaign.title.toLowerCase().includes(q);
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

  return (
    <CreatorShell page="campaigns">
      <div className="tab-bar">
        <div className="seg-tabs">
          <button type="button" className={cx('seg-tab', tab === 'open' && 'active')} onClick={() => setTab('open')}>
            {L('เปิดให้เข้าร่วม', 'Open to Join')} <span className="seg-count num">{open.length}</span>
          </button>
          <button type="button" className={cx('seg-tab', tab === 'pending' && 'active')} onClick={() => setTab('pending')}>
            {L('รอพิจารณา', 'Under Review')} <span className="seg-count num">{pending.length}</span>
          </button>
        </div>
        <div className="search-box">
          <SearchIcon />
          <input className="search-input" type="text" value={query} onChange={event => setQuery(event.target.value)} placeholder={L('ค้นหาชื่อแบรนด์หรือแคมเปญ...', 'Search brand or campaign...')} />
        </div>
      </div>

      {error && !selected && <Notice tone="error">{error}</Notice>}

      {tab === 'open' ? (
        <div className="camp-grid">
          {open.filter(matches).map(campaign => {
            const previous = engagementFor(campaign.id);
            return (
              <div key={campaign.id} className="camp-card">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Pill tone="green"><CheckIcon size={12} /> {L('แบรนด์ยืนยันตัวตน', 'Verified Brand')}</Pill>
                  {campaign.briefReady === false && <Pill tone="amber">{L('บรีฟกำลังมา', 'Brief coming soon')}</Pill>}
                  {previous?.status === 'declined' && <Pill tone="gray">{L('เคยยกเลิก', 'Previously declined')}</Pill>}
                </div>
                <div className="brand-row">
                  <div className="brand-sq">{initialsOf(campaign.brand)}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--cp-muted)' }}>{L('กำหนดส่ง', 'Due')} {formatDay(campaign.deadline ?? campaign.endDate, lang)}</div>
                    <div style={{ fontSize: 13.5, fontWeight: 800 }}>{campaign.brand}</div>
                  </div>
                </div>
                <div className="camp-title">{campaign.title}</div>
                <div className="camp-desc">{campaign.description}</div>
                <div className="camp-foot">
                  <div>
                    <div className="camp-plat">{campaign.targetPlatforms.join(' / ')}</div>
                    <div className="camp-price num">{campaign.budget ? baht(campaign.budget) : L('ค่าตอบแทนตามตกลง', 'Fee on agreement')}</div>
                  </div>
                  <button type="button" className="btn btn-dark btn-sm" onClick={() => { setError(''); setSelectedId(campaign.id); }}>
                    {L('ขอเข้าร่วม / ดูบรีฟ', 'Request to Join / Brief')}
                  </button>
                </div>
              </div>
            );
          })}
          {open.filter(matches).length === 0 && (
            <div className="card" style={{ gridColumn: '1/-1', textAlign: 'center', color: 'var(--cp-muted)', padding: 36 }}>
              {q ? L('ไม่พบแคมเปญที่ตรงกับการค้นหา', 'No matching campaigns found') : L('ยังไม่มีแคมเปญที่เปิดรับ', 'No open campaigns right now')}
            </div>
          )}
        </div>
      ) : (
        <div className="horiz-list">
          {pending.filter(item => matches(item.campaign)).map(({ engagement, campaign }) => (
            <div key={engagement.id} className="horiz-card">
              <div className="horiz-left" onClick={() => setSelectedId(campaign.id)}>
                <div className="horiz-icon">{initialsOf(campaign.brand)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                    <Pill tone="amber" dot>{L('รอแบรนด์พิจารณา', 'Pending Review')}</Pill>
                    <span style={{ fontSize: 12, color: 'var(--cp-muted)' }}>{L('ส่งคำขอเข้าร่วมแล้ว', 'Join request sent')} • {formatDay(engagement.createdAt, lang)}</span>
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 800 }}>{campaign.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', marginTop: 2 }}>
                    {campaign.brand} • {campaign.targetPlatforms.join(' / ')}{campaign.budget ? <> • <strong style={{ color: 'var(--text)' }} className="num">{baht(campaign.budget)}</strong></> : null}
                  </div>
                </div>
              </div>
              <div className="horiz-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedId(campaign.id)}>{L('ดูรายละเอียด', 'Details')}</button>
                <button type="button" className="btn btn-outline btn-sm" disabled={busy !== null} onClick={() => void withdraw(engagement)}>
                  {busy === engagement.id ? L('กำลังยกเลิก…', 'Withdrawing…') : L('ยกเลิกคำขอ', 'Withdraw')}
                </button>
              </div>
            </div>
          ))}
          {pending.length === 0 && (
            <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)', padding: 36 }}>{L('ไม่มีคำขอที่รอพิจารณา', 'No pending join requests')}</div>
          )}
        </div>
      )}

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
                <button type="button" className="btn btn-brand" disabled={busy !== null} onClick={() => void requestJoin(selected)}>
                  {busy === selected.id ? L('กำลังส่ง…', 'Sending…') : L('ส่งคำขอเข้าร่วม', 'Request to Join')}
                </button>
              ) : null}
            </div>
          </>
        )}
      </Modal>
    </CreatorShell>
  );
}
