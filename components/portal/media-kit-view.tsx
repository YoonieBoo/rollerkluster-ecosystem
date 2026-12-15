'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useL } from '@/lib/language-context';
import type { MediaKit, MediaKitPost } from '@/lib/portal/media-kit';
import { PlayIcon } from './icons';
import { Modal, Pill, SectionHead, TierPill, compactNumber, cx, initialsOf } from './ui';

const GRADIENTS = [
  'linear-gradient(160deg,#2563eb,#1e3a8a)',
  'linear-gradient(160deg,#c2410c,#7c2d12)',
  'linear-gradient(160deg,#7457E6,#3B2A9E)',
  'linear-gradient(160deg,#ca8a04,#713f12)',
  'linear-gradient(160deg,#db2777,#831843)',
  'linear-gradient(160deg,#059669,#064e3b)',
];

type Sort = 'latest' | 'popular' | 'oldest';

/** Left profile card of the media kit. */
export function MediaKitSummary({ kit, actions, avatarUrl, avatarAction }: { kit: MediaKit; actions?: ReactNode; avatarUrl?: string | null; avatarAction?: ReactNode }) {
  const L = useL();
  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, marginBottom: 14 }}>
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt={kit.name} style={{ width: 68, height: 68, borderRadius: '50%', objectFit: 'cover', border: '1.5px solid var(--brand-border)' }} />
        ) : (
          <div className="avatar" style={{ width: 68, height: 68, fontSize: 22 }}>{initialsOf(kit.name)}</div>
        )}
        {avatarAction}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 17, fontWeight: 800 }}>{kit.name}</span>
        <TierPill tier={kit.tier} />
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', marginTop: 2, marginBottom: 14 }}>{kit.handle}</div>
      <div className="mini-stats-3" style={{ marginBottom: 14 }}>
        <div><div className="v num">{compactNumber(kit.followers)}</div><div className="l">{L('ผู้ติดตาม', 'Followers')}</div></div>
        <div><div className="v num" style={{ color: 'var(--brand)' }}>{kit.engagementRate ? `${kit.engagementRate}%` : '—'}</div><div className="l">{L('ER เฉลี่ย', 'Avg ER')}</div></div>
        <div><div className="v num">{kit.avgViews ? compactNumber(kit.avgViews) : '—'}</div><div className="l">{L('วิวเฉลี่ย', 'Avg Views')}</div></div>
      </div>
      {actions}
      {kit.bio && <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, margin: '14px 0 12px' }}>{kit.bio}</p>}
      {kit.platforms.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {kit.platforms.map(platform => <Pill key={platform.name} tone="gray">{platform.name}</Pill>)}
        </div>
      )}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 6, fontSize: 12.5, color: 'var(--text-2)' }}>
        {kit.engagementRate ? <div>• {L(`อัตราการมีส่วนร่วมเฉลี่ย ${kit.engagementRate}%`, `${kit.engagementRate}% Average Engagement Rate`)}</div> : null}
        {(kit.university || kit.faculty) && <div>• {[kit.university, kit.faculty].filter(Boolean).join(' • ')}</div>}
        {kit.province && <div>• {kit.province}</div>}
      </div>
    </div>
  );
}

/** Right column: intro, video portfolio and audience snapshot. */
export function MediaKitBody({ kit, insightAction, extra }: { kit: MediaKit; insightAction?: ReactNode; extra?: ReactNode }) {
  const L = useL();
  const [sort, setSort] = useState<Sort>('latest');
  const [playing, setPlaying] = useState<MediaKitPost | null>(null);
  const posts = [...kit.posts].sort((a, b) => {
    if (sort === 'popular') return b.views - a.views;
    const at = (value: string | null) => (value ? new Date(value).getTime() : 0);
    return sort === 'latest' ? at(b.approvedAt) - at(a.approvedAt) : at(a.approvedAt) - at(b.approvedAt);
  });
  const firstName = kit.name;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
      <div className="card">
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>{L(`สวัสดี ฉันคือ ${firstName}`, `Hello, I'm ${firstName}`)}</div>
        <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>{kit.bio || L('ครีเอเตอร์นักศึกษาบน RollerKluster', 'Student creator on RollerKluster.')}</p>
        {kit.categories.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
            {kit.categories.map(category => <Pill key={category} tone="gray">{category}</Pill>)}
          </div>
        )}
      </div>

      <div className="card">
        <SectionHead title={`${L('ผลงานวิดีโอ', 'Video Portfolio')} (${kit.posts.length})`} sub={L('คลิกที่ผลงานเพื่อเปิดโพสต์จริง', 'Click any video to open the post')}>
          <div className="filter-pills">
            {([['latest', L('ล่าสุด', 'Latest')], ['popular', L('ยอดนิยม', 'Popular')], ['oldest', L('เก่าสุด', 'Oldest')]] as [Sort, string][]).map(([key, label]) => (
              <button key={key} type="button" className={cx('f-pill', sort === key && 'active')} onClick={() => setSort(key)}>{label}</button>
            ))}
          </div>
        </SectionHead>
        {posts.length === 0 ? (
          <div className="cal-mob-empty" style={{ display: 'block' }}>{L('ผลงานที่แบรนด์อนุมัติจะแสดงที่นี่', 'Brand-approved work will show here')}</div>
        ) : (
          <div className="vid-grid">
            {posts.map((post, index) => {
              const card = (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="pill" style={{ background: 'rgba(0,0,0,0.25)', color: '#fff' }}>{post.platform || L('โพสต์', 'Post')}</span>
                  </div>
                  <div className="vid-play"><PlayIcon /></div>
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', opacity: 0.85 }}>{post.brand}</div>
                    <div style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.3 }}>{post.title}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 3 }} className="num">{compactNumber(post.views)} {L('วิว', 'views')} • {compactNumber(post.likes)} {L('ไลก์', 'likes')}</div>
                  </div>
                </>
              );
              // Real cover behind a dark fade so the text stays readable; the
              // colour gradient is only the fallback when no cover is available.
              const background = post.cover
                ? `linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 35%, rgba(0,0,0,0.75) 100%), url("${post.cover}") center / cover no-repeat, ${GRADIENTS[index % GRADIENTS.length]}`
                : GRADIENTS[index % GRADIENTS.length];
              if (post.embedUrl && post.inlinePlayer) {
                return (
                  <div key={post.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <iframe
                      src={post.embedUrl}
                      title={`${post.brand} — ${post.title}`}
                      loading="lazy"
                      className="vid-card"
                      style={{ padding: 0, border: 0, background: '#000', width: '100%', aspectRatio: '9 / 16' }}
                      allow="encrypted-media; fullscreen; picture-in-picture"
                      allowFullScreen
                    />
                    <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--cp-muted)' }}>{post.brand}</div>
                    <div style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.3 }}>{post.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--cp-muted)' }} className="num">{compactNumber(post.views)} {L('วิว', 'views')} • {compactNumber(post.likes)} {L('ไลก์', 'likes')}</div>
                  </div>
                );
              }
              if (post.embedUrl) {
                return (
                  <button key={post.id} type="button" className="vid-card" style={{ background, textAlign: 'left' }} onClick={() => setPlaying(post)}>{card}</button>
                );
              }
              return post.url ? (
                <a key={post.id} href={post.url} target="_blank" rel="noreferrer" className="vid-card" style={{ background }}>{card}</a>
              ) : (
                <div key={post.id} className="vid-card" style={{ background }}>{card}</div>
              );
            })}
          </div>
        )}
      </div>

      {extra}

      <div className="card">
        <SectionHead
          title={L('ภาพรวมผู้ชม', 'Audience Snapshot')}
          sub={L('จุดขาย 3 ข้อที่แบรนด์ใช้ตัดสินใจจ้างคุณ', '3 key selling points brands use to book you')}
        >
          {kit.insight ? <Pill tone="brand" dot>{kit.insight.audience_source === 'instagram' ? L('AI + ข้อมูล Instagram', 'AI + Instagram data') : L('AI จากโปรไฟล์', 'AI from profile')}</Pill> : insightAction}
        </SectionHead>
        {kit.insight ? (
          <>
            <div className="aud-grid">
              <div className="aud-card">
                <div><Pill tone="brand">1. {L('บุคลิกผู้ชม', 'AI Persona')}</Pill></div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{kit.insight.persona_title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', lineHeight: 1.5 }}>{kit.insight.persona_text}</div>
              </div>
              <div className="aud-card">
                <div><Pill tone="green">2. {L('พื้นที่ & การเข้าถึง', 'Top Locations & Reach')}</Pill></div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{kit.insight.locations_title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', lineHeight: 1.5 }}>{kit.insight.locations_text}</div>
              </div>
              <div className="aud-card">
                <div><Pill tone="blue">3. {L('คีย์เวิร์ดยอดนิยม', 'Top Keywords')}</Pill></div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{L('คีย์เวิร์ดที่ผู้ชมสนใจ', 'High-Intent Audience Keywords')}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {kit.insight.keywords.map(keyword => <Pill key={keyword} tone="gray">{keyword}</Pill>)}
                </div>
              </div>
            </div>
            {kit.insight.strengths.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
                {kit.insight.strengths.map(strength => <Pill key={strength} tone="green">✓ {strength}</Pill>)}
              </div>
            )}
            {insightAction && <div style={{ marginTop: 12 }}>{insightAction}</div>}
          </>
        ) : (
          <div className="cal-mob-empty" style={{ display: 'block' }}>
            {L('ยังไม่มีข้อมูลผู้ชม กดสแกน AI Insights เพื่อสร้าง', 'No audience snapshot yet. Scan AI Insights to create one.')}
          </div>
        )}
      </div>

      <Modal open={Boolean(playing)} onClose={() => setPlaying(null)} title={playing ? `${playing.brand} • ${playing.title}` : ''}>
        {playing?.embedUrl && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <iframe
              key={playing.id}
              src={playing.embedUrl}
              title={playing.title}
              style={{ width: '100%', maxWidth: 340, aspectRatio: '9 / 16', border: 0, borderRadius: 14, background: '#000' }}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
            />
            <div style={{ fontSize: 12.5, color: 'var(--cp-muted)' }} className="num">
              {compactNumber(playing.views)} {L('วิว', 'views')} • {compactNumber(playing.likes)} {L('ไลก์', 'likes')}
              {playing.url && <> • <a href={playing.url} target="_blank" rel="noreferrer" style={{ color: 'var(--brand)', fontWeight: 700 }}>{L(`เปิดใน ${playing.platform || 'แอป'}`, `Open in ${playing.platform || 'app'}`)}</a></>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
