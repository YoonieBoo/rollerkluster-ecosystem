'use client';

import { useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal, INVITE_STATUSES } from '@/lib/portal/use-portal';
import type { Campaign, Engagement } from '@/lib/mock-data';
import { CreatorShell } from '../shell';
import { BriefDetails } from '../modals';
import { Modal, Notice, Pill, baht, cx, formatDay, initialsOf, useToast } from '../ui';

type Filter = 'pending' | 'accepted' | 'declined';

const ACCEPTED = new Set<Engagement['status']>(['accepted', 'active', 'completed']);

export function CreatorInvites() {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const portal = usePortal();
  const [filter, setFilter] = useState<Filter>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Invites are engagements the brand started (match score set by matching or
  // a manual invite); join requests the creator sent live on Campaigns.
  const all = portal.creatorEngagements
    .filter(engagement => engagement.status !== 'requested')
    .map(engagement => ({ engagement, campaign: portal.campaignById.get(engagement.campaignId) }))
    .filter((item): item is { engagement: Engagement; campaign: Campaign } => Boolean(item.campaign));
  const groups: Record<Filter, typeof all> = {
    pending: all.filter(item => INVITE_STATUSES.has(item.engagement.status)),
    accepted: all.filter(item => ACCEPTED.has(item.engagement.status)),
    declined: all.filter(item => item.engagement.status === 'declined'),
  };
  const list = groups[filter];
  const selected = all.find(item => item.engagement.id === selectedId) ?? null;

  const reply = async (engagement: Engagement, status: 'accepted' | 'declined') => {
    setError('');
    setBusy(`${engagement.id}:${status}`);
    try {
      await portal.updateEngagementStatus(engagement.id, status);
      toast(status === 'accepted' ? L('ตอบรับงานแล้ว เริ่มส่งผลงานได้ที่เมนูส่งเนื้อหา', 'Invite accepted — submit your content under Submissions') : L('ปฏิเสธคำเชิญแล้ว', 'Invite declined'));
      setSelectedId(null);
    } catch (replyError) {
      setError(replyError instanceof Error ? replyError.message : L('ทำรายการไม่สำเร็จ', 'Something went wrong.'));
    } finally {
      setBusy(null);
    }
  };

  const actions = (engagement: Engagement) => INVITE_STATUSES.has(engagement.status) ? (
    <>
      <button type="button" className="btn btn-outline btn-sm" disabled={busy !== null} onClick={() => void reply(engagement, 'declined')}>
        {busy === `${engagement.id}:declined` ? L('กำลังปฏิเสธ…', 'Declining…') : L('ปฏิเสธ', 'Decline')}
      </button>
      <button type="button" className="btn btn-dark btn-sm" disabled={busy !== null} onClick={() => void reply(engagement, 'accepted')}>
        {busy === `${engagement.id}:accepted` ? L('กำลังตอบรับ…', 'Accepting…') : L('ตอบรับงาน', 'Accept Invite')}
      </button>
    </>
  ) : null;

  return (
    <CreatorShell page="invites">
      <div className="tab-bar">
        <div className="seg-tabs">
          {([
            ['pending', L('รอตอบรับ', 'Pending')],
            ['accepted', L('ตอบรับแล้ว', 'Accepted')],
            ['declined', L('ปฏิเสธ', 'Declined')],
          ] as [Filter, string][]).map(([key, label]) => (
            <button key={key} type="button" className={cx('seg-tab', filter === key && 'active')} onClick={() => setFilter(key)}>
              {label} <span className="seg-count num">{groups[key].length}</span>
            </button>
          ))}
        </div>
      </div>

      {error && !selected && <Notice tone="error">{error}</Notice>}

      <div className="horiz-list">
        {list.map(({ engagement, campaign }) => (
          <div key={engagement.id} className="horiz-card">
            <div className="horiz-left" onClick={() => setSelectedId(engagement.id)}>
              <div className="horiz-icon">{initialsOf(campaign.brand)}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                  {INVITE_STATUSES.has(engagement.status) ? (
                    <>
                      <Pill tone="blue" dot>{L('คำเชิญใหม่', 'New Invite')}</Pill>
                      <span style={{ fontSize: 12, color: 'var(--cp-muted)' }}>{L('ได้รับเมื่อ', 'Received')} {formatDay(engagement.createdAt, lang)}</span>
                    </>
                  ) : engagement.status === 'declined' ? (
                    <Pill tone="gray" dot>{L('ปฏิเสธแล้ว', 'Declined')}</Pill>
                  ) : (
                    <Pill tone="green" dot>{engagement.status === 'completed' ? L('เสร็จสิ้น', 'Completed') : L('ตอบรับแล้ว', 'Accepted')}</Pill>
                  )}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 800 }}>{campaign.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', marginTop: 2 }}>
                  {campaign.brand} • {campaign.targetPlatforms.join(' / ')}
                  {engagement.fee ? <> • <strong style={{ color: 'var(--text)' }} className="num">{baht(engagement.fee)}</strong></> : null}
                </div>
              </div>
            </div>
            <div className="horiz-actions">
              {actions(engagement) ?? (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedId(engagement.id)}>{L('ดูบรีฟ', 'View Brief')}</button>
              )}
            </div>
          </div>
        ))}
        {list.length === 0 && (
          <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)', padding: 38 }}>{L('ไม่มีรายการคำเชิญในหมวดนี้', 'No invitations in this status')}</div>
        )}
      </div>

      <Modal
        open={Boolean(selected)}
        wide
        onClose={() => setSelectedId(null)}
        title={selected ? (
          <div>
            <div style={{ fontSize: 12, color: 'var(--brand)', fontWeight: 700 }}>{selected.campaign.brand}{selected.engagement.fee ? ` • ${baht(selected.engagement.fee)}` : ''}</div>
            <div className="modal-title">{selected.campaign.title}</div>
          </div>
        ) : ''}
      >
        {selected && (
          <>
            <BriefDetails campaign={selected.campaign} fee={selected.engagement.fee} />
            {error && <Notice tone="error">{error}</Notice>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {actions(selected.engagement) ?? <button type="button" className="btn btn-outline" onClick={() => setSelectedId(null)}>{L('ปิด', 'Close')}</button>}
            </div>
          </>
        )}
      </Modal>
    </CreatorShell>
  );
}
