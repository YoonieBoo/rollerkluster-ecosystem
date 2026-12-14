'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useL } from '@/lib/language-context';
import { useLeaderboard } from '@/lib/portal/queries';
import { READINESS_WEIGHTS } from '@/lib/portal/readiness';
import type { LeaderboardEntry } from '@/lib/portal/leaderboard';
import { CreatorShell } from '../shell';
import { AiScanButton } from '../ai-scan';
import { Notice, Pill, TierPill, cx, initialsOf } from '../ui';

export function CreatorLeaderboard() {
  const L = useL();
  const { data, isLoading, error } = useLeaderboard();
  const [filter, setFilter] = useState('all');
  const me = data?.me ?? null;

  const universities = Array.from(new Set((data?.entries ?? []).map(entry => entry.university).filter((item): item is string => Boolean(item))));
  const categoryCounts = new Map<string, number>();
  for (const entry of data?.entries ?? []) for (const category of entry.categories) categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  const categories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name]) => name);
  const myUniversity = me?.university && universities.includes(me.university) ? me.university : null;
  const filters = ['all', ...(myUniversity ? [`uni:${myUniversity}`] : []), ...categories.map(category => `cat:${category}`)];
  const label = (key: string) => key === 'all' ? L('ทั้งหมด', 'All') : key.slice(4);

  const visible = (data?.entries ?? []).filter(entry => {
    if (filter === 'all') return true;
    if (filter.startsWith('uni:')) return entry.university === filter.slice(4);
    return entry.categories.includes(filter.slice(4));
  });
  const podium = visible.slice(0, 3);
  const rest = visible.slice(3);
  const third = data?.entries[2];
  const toTop3 = me && third && me.rank > 3 ? Math.max(1, third.score - me.score + (third.score === me.score ? 1 : 0)) : 0;

  const parts = me ? [
    { label: L('โปรไฟล์ & ยืนยันตัวตน', 'Profile & AI Verified'), weight: READINESS_WEIGHTS.profile, value: me.parts.profile },
    { label: L('ส่งงานตรงเวลา', 'On-Time Delivery'), weight: READINESS_WEIGHTS.onTime, value: me.parts.onTime },
    { label: L('คุณภาพผลงาน', 'Content Quality'), weight: READINESS_WEIGHTS.quality, value: me.parts.quality },
    { label: L('ความสม่ำเสมอ', 'Consistency'), weight: READINESS_WEIGHTS.consistency, value: me.parts.consistency },
  ] : [];

  return (
    <CreatorShell page="leaderboard">
      {error && <Notice tone="error">{error instanceof Error ? error.message : L('โหลดกระดานอันดับไม่สำเร็จ', 'Could not load the leaderboard.')}</Notice>}
      <div className="lb-grid">
        <div className="lb-left">
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Pill tone="brand">{L('ความพร้อมของฉัน', 'My Readiness')}</Pill>
              {me && <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--brand)' }}>#{me.rank}</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
              <span style={{ fontSize: 34, fontWeight: 900, letterSpacing: '-0.03em' }} className="num">{me ? me.score : '—'}</span>
              <span style={{ fontSize: 15, color: 'var(--cp-muted)', fontWeight: 700 }}>/ 100</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--cp-muted)', marginBottom: 14 }}>
              {data ? L(`จากครีเอเตอร์ทั้งหมด ${data.total} คน`, `Out of ${data.total} active campus creators`) : L('กำลังคำนวณ…', 'Calculating…')}
            </div>
            {parts.map(part => (
              <div key={part.label} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 5 }}>
                  <span>{part.label} ({part.weight}%)</span>
                  <span className="num">{part.value === null ? L('ยังไม่มีข้อมูล', 'No data yet') : `${Math.round(part.value * 100)}%`}</span>
                </div>
                <div className="prog-track"><div className="prog-fill" style={{ width: `${Math.round((part.value ?? 0) * 100)}%` }} /></div>
              </div>
            ))}
            {!me && !isLoading && data && (
              <div style={{ fontSize: 12, color: 'var(--cp-muted)', marginBottom: 12 }}>{L('ทำโปรไฟล์ให้ครบเพื่อเข้าร่วมกระดานอันดับ', 'Finish your profile to join the leaderboard.')}</div>
            )}
            <AiScanButton className="w-full" label={L('อัปเดต AI Insights', 'Update AI Insights')} />
            <p style={{ fontSize: 11, color: 'var(--cp-muted)', marginTop: 10, lineHeight: 1.5 }}>
              {L('คะแนนคำนวณจากโปรไฟล์ การส่งงานก่อนกำหนด ผลงานที่ผ่านตั้งแต่รอบแรก และการส่งงานในช่วง 8 สัปดาห์ล่าสุด', 'Calculated from your profile, submitting before deadlines, first-review approvals and activity over the last 8 weeks.')}
            </p>
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          <div className="filter-pills" style={{ marginBottom: 16 }}>
            {filters.map(key => (
              <button key={key} type="button" className={cx('f-pill', filter === key && 'active')} onClick={() => setFilter(key)}>{label(key)}</button>
            ))}
          </div>

          {isLoading && <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)' }}>{L('กำลังโหลด…', 'Loading…')}</div>}

          {podium.length > 0 && (
            <div className="podium-3">
              {[podium[1], podium[0], podium[2]].map((entry, index) => entry ? (
                <PodiumCard key={entry.id} entry={entry} position={index === 1 ? 1 : index === 0 ? 2 : 3} isMe={entry.id === me?.id} />
              ) : <div key={`empty-${index}`} />)}
            </div>
          )}

          <div className="lb-list">
            {rest.map(entry => (
              <div key={entry.id} className={cx('lb-row', entry.id === me?.id && 'me')}>
                <div className="lb-row-left">
                  <span className="lb-num num">{entry.rank}</span>
                  <div className="avatar">{initialsOf(entry.name)}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.name}</span>
                      {entry.id === me?.id && <span style={{ color: 'var(--brand)', fontSize: 11.5 }}>{L('คุณ', 'You')}</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--cp-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {[entry.university, entry.categories[0], entry.onTime !== null ? `${L('ตรงเวลา', 'On-time')} ${Math.round(entry.onTime * 100)}%` : null].filter(Boolean).join(' • ')}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <Pill tone="gray">{entry.tier}</Pill>
                  <span className="lb-score num">{entry.score}</span>
                </div>
              </div>
            ))}
            {!isLoading && visible.length === 0 && data && (
              <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)' }}>{L('ไม่มีครีเอเตอร์ในหมวดนี้', 'No creators in this group')}</div>
            )}
          </div>

          {me && (
            <div className="lb-my-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 18, fontWeight: 900 }}>#{me.rank}</span>
                <div className="avatar" style={{ background: '#fff', color: 'var(--text)', border: 'none' }}>{initialsOf(me.name)}</div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{me.name}</div>
                  <div style={{ fontSize: 12, opacity: 0.8 }}>
                    {me.rank <= 3 ? L('คุณอยู่ใน Top 3!', 'You are in the Top 3!') : L(`อีก ${toTop3} คะแนนเพื่อเข้า Top 3`, `${toTop3} more readiness points needed to reach Top 3`)}
                  </div>
                </div>
              </div>
              <Link href="/submissions" className="btn btn-brand btn-sm">{L('ส่งงานเพื่อเพิ่มคะแนน', 'Submit Work to Boost')}</Link>
            </div>
          )}
        </div>
      </div>
    </CreatorShell>
  );
}

function PodiumCard({ entry, position, isMe }: { entry: LeaderboardEntry; position: 1 | 2 | 3; isMe: boolean }) {
  const L = useL();
  const tone = position === 1 ? 'gold' : position === 2 ? 'silver' : 'bronze';
  return (
    <div className={cx('pod-card', position === 1 && 'r1')} style={isMe ? { borderColor: 'var(--brand)' } : undefined}>
      <div className={cx('pod-rank-num', tone)}>{position}</div>
      <div className="pod-avatar">{initialsOf(entry.name)}</div>
      <div className="pod-name">{entry.name}{isMe ? ` (${L('คุณ', 'You')})` : ''}</div>
      <div className="pod-uni">{entry.university ?? ''}</div>
      {position === 1 ? <TierPill tier={entry.tier} /> : <Pill tone="gray">{entry.tier}</Pill>}
      <div className="pod-score num" style={position === 1 ? { color: 'var(--brand)' } : undefined}>{entry.score} pts</div>
    </div>
  );
}
