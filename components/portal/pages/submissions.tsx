'use client';

import { useMemo, useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal, type Job } from '@/lib/portal/use-portal';
import { useMessageThreads } from '@/lib/portal/queries';
import { buildNotifications, CreatorShell } from '../shell';
import { JobModal, MessagesModal, jobStatusPill } from '../modals';
import { CardIcon, MessageIcon, VideoIcon } from '../icons';
import { KpiCard, Pill, SectionHead, Stepper, baht, cx, formatDay, initialsOf, timeAgo } from '../ui';

type Filter = 'all' | 'todo' | 'review' | 'done';

export function CreatorSubmissions() {
  const L = useL();
  const { lang } = useLanguage();
  const portal = usePortal();
  const { data: threadData } = useMessageThreads();
  const [filter, setFilter] = useState<Filter>('all');
  const [openJobId, setOpenJobId] = useState<string | null>(null);
  const [contactJobId, setContactJobId] = useState<string | null>(null);

  const jobs = portal.jobs;
  const groups: Record<Filter, Job[]> = {
    all: jobs,
    todo: jobs.filter(job => job.state === 'draft_needed' || job.state === 'revision'),
    review: jobs.filter(job => job.state === 'in_review'),
    done: jobs.filter(job => job.state === 'done'),
  };
  const order = { revision: 0, draft_needed: 1, in_review: 2, done: 3 } as const;
  const list = [...groups[filter]].sort((a, b) => order[a.state] - order[b.state] || (a.deadline ?? '').localeCompare(b.deadline ?? ''));
  const openJob = jobs.find(job => job.engagement.id === openJobId) ?? null;
  const contactJob = jobs.find(job => job.engagement.id === contactJobId) ?? null;
  const unreadByCampaign = new Map((threadData?.threads ?? []).map(thread => [thread.campaignId, thread.unread]));

  const activeValue = portal.activeJobs.reduce((sum, job) => sum + job.fee, 0);
  const updates = useMemo(() => {
    const reviewUpdates = buildNotifications(portal).filter(item => item.id.startsWith('review-'));
    const messageUpdates = (threadData?.threads ?? [])
      .filter(thread => thread.unread > 0)
      .map(thread => {
        const campaign = portal.campaignById.get(thread.campaignId);
        return {
          id: `msg-${thread.campaignId}`,
          at: thread.lastAt,
          tone: 'brand' as const,
          labelTh: 'ข้อความใหม่', labelEn: 'New Message',
          brand: campaign?.brand ?? 'Brand',
          textTh: thread.lastBody, textEn: thread.lastBody,
          campaignId: thread.campaignId,
        };
      });
    return [...messageUpdates, ...reviewUpdates]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 6);
  }, [portal, threadData]);

  const jobForCampaign = (campaignId: string) => jobs.find(job => job.campaign.id === campaignId);

  return (
    <CreatorShell page="submissions">
      <div className="tab-bar">
        <div className="seg-tabs">
          {([
            ['all', L('ทั้งหมด', 'All')],
            ['todo', L('รอส่งผลงาน', 'To Submit')],
            ['review', L('รอแบรนด์ตรวจ', 'In Review')],
            ['done', L('เสร็จสิ้น', 'Completed')],
          ] as [Filter, string][]).map(([key, label]) => (
            <button key={key} type="button" className={cx('seg-tab', filter === key && 'active')} onClick={() => setFilter(key)}>
              {label} <span className="seg-count num">{groups[key].length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="sub-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {list.map(job => {
            const unread = unreadByCampaign.get(job.campaign.id) ?? 0;
            return (
              <div key={job.engagement.id} className="sub-card">
                <div className="sub-main">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{job.campaign.title}</div>
                    {jobStatusPill(job, L)}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--cp-muted)' }}>{job.campaign.description}</div>
                  <div className="sub-meta-row">
                    {job.fee > 0 && <span className="sub-meta-price num">{baht(job.fee)}</span>}
                    <span>• {job.latest?.platform ?? job.campaign.targetPlatforms.slice(0, 2).join(' / ')}</span>
                    <span>• {L('กำหนดส่ง', 'Due')}: <strong>{formatDay(job.deadline, lang)}</strong></span>
                  </div>
                  <Stepper step={job.step} done={job.state === 'done'} />
                </div>
                <div className="sub-side">
                  <div className="brand-row">
                    <div className="brand-sq">{initialsOf(job.campaign.brand)}</div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800 }}>{job.campaign.brand}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--cp-muted)' }}>{job.campaign.targetNiches.slice(0, 2).join(' & ')}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setContactJobId(job.engagement.id)}>
                      <MessageIcon /> {L('ติดต่อแบรนด์', 'Contact Brand')}
                      {unread > 0 && <span className="nav-badge num" style={{ marginLeft: 4 }}>{unread}</span>}
                    </button>
                    <button type="button" className="btn btn-brand btn-sm" onClick={() => setOpenJobId(job.engagement.id)}>
                      {job.state === 'done' || job.state === 'in_review' ? L('ดูรายละเอียด', 'Details') : L('รายละเอียด / ส่งงาน', 'Details / Submit')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {list.length === 0 && (
            <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)', padding: 38 }}>
              {jobs.length === 0
                ? L('ยังไม่มีงาน ตอบรับคำเชิญหรือขอเข้าร่วมแคมเปญเพื่อเริ่ม', 'No jobs yet. Accept an invite or request to join a campaign to start.')
                : L('ไม่มีงานในหมวดนี้', 'No jobs in this status')}
            </div>
          )}
        </div>

        <div className="home-right">
          <div className="card">
            <SectionHead title={L('ภาพรวมงาน', 'Work Overview')} />
            <div className="kpi-v2-stack">
              <KpiCard
                label={L('กำลังดำเนินการ', 'In Progress')}
                icon={<VideoIcon size={16} />}
                value={portal.activeJobs.length}
                sub={L(`รอส่งผลงาน: ${groups.todo.length} • เสร็จแล้ว: ${groups.done.length}`, `To submit: ${groups.todo.length} • Done: ${groups.done.length}`)}
              />
              <KpiCard
                label={L('มูลค่างานที่กำลังทำ', 'Total Active Value')}
                icon={<CardIcon size={16} />}
                value={baht(activeValue)}
                sub={L('รวมทุกงานที่ยังไม่ปิด', 'Across all active jobs')}
              />
            </div>
          </div>

          <div className="card">
            <SectionHead title={L('อัปเดตล่าสุด', 'Recent Updates')} />
            <div className="upd-list">
              {updates.length === 0 && <div className="cal-mob-empty" style={{ display: 'block' }}>{L('ยังไม่มีอัปเดต', 'No updates yet')}</div>}
              {updates.map(update => {
                const campaignId = 'campaignId' in update ? update.campaignId : undefined;
                return (
                  <button
                    key={update.id}
                    type="button"
                    className="upd-item"
                    onClick={() => {
                      if (campaignId) {
                        const job = jobForCampaign(campaignId);
                        if (job) setContactJobId(job.engagement.id);
                      } else {
                        const submissionId = update.id.replace('review-', '');
                        const job = jobs.find(item => item.submissions.some(submission => submission.id === submissionId));
                        if (job) setOpenJobId(job.engagement.id);
                      }
                    }}
                  >
                    <div className="upd-top">
                      <Pill tone={update.tone} dot>{L(update.labelTh, update.labelEn)}</Pill>
                      <span className="upd-time">{timeAgo(update.at, lang)}</span>
                    </div>
                    <div className="upd-brand">{update.brand}</div>
                    <div className="upd-msg">{L(update.textTh, update.textEn)}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <JobModal job={openJob} portal={portal} onClose={() => setOpenJobId(null)} onContact={job => { setOpenJobId(null); setContactJobId(job.engagement.id); }} />
      <MessagesModal
        campaign={contactJob ? { id: contactJob.campaign.id, brand: contactJob.campaign.brand, title: contactJob.campaign.title } : null}
        side="creator"
        onClose={() => setContactJobId(null)}
      />
    </CreatorShell>
  );
}
