'use client';

import { useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal, type Job } from '@/lib/portal/use-portal';
import { useMessageThreads } from '@/lib/portal/queries';
import { CreatorShell } from '../shell';
import { JobModal, MessagesModal, jobStatusPill } from '../modals';
import { MessageIcon } from '../icons';
import { cx, formatDay, initialsOf } from '../ui';

type Filter = 'all' | 'todo' | 'review' | 'done';

const ORDER = { revision: 0, draft_needed: 1, in_review: 2, done: 3 } as const;

/** 4 segments: finished steps green, the current step violet, the rest grey. */
function ProgressBar({ job }: { job: Job }) {
  const done = job.state === 'done';
  const current = done ? 4 : job.step;
  return (
    <div className="subt-progress">
      <div className="subt-bar" aria-hidden="true">
        {[1, 2, 3, 4].map(n => (
          <span key={n} className={cx('subt-seg', (done || n < current) && 'done', !done && n === current && 'current')} />
        ))}
      </div>
      <span className="subt-count num">{current}/4</span>
    </div>
  );
}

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
  const list = [...groups[filter]].sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.deadline ?? '').localeCompare(b.deadline ?? ''));
  const openJob = jobs.find(job => job.engagement.id === openJobId) ?? null;
  const contactJob = jobs.find(job => job.engagement.id === contactJobId) ?? null;
  const unreadByCampaign = new Map((threadData?.threads ?? []).map(thread => [thread.campaignId, thread.unread]));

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

      <div className="subt">
        <div className="subt-head" role="row">
          <span>{L('แคมเปญ', 'Campaign')}</span>
          <span>{L('แบรนด์', 'Brand')}</span>
          <span>{L('แพลตฟอร์ม · กำหนดส่ง', 'Platform · Due')}</span>
          <span>{L('ความคืบหน้า', 'Progress')}</span>
          <span />
        </div>

        {list.map(job => {
          const unread = unreadByCampaign.get(job.campaign.id) ?? 0;
          const platform = job.latest?.platform ?? job.campaign.targetPlatforms[0] ?? '—';
          return (
            <div key={job.engagement.id} className="subt-row" role="row">
              <div className="subt-cell subt-campaign">
                <div className="subt-title">{job.campaign.title}</div>
                {job.campaign.briefReady !== false && <div className="subt-desc">{job.campaign.description}</div>}
              </div>

              <div className="subt-cell subt-brand">
                <div className="brand-sq">{initialsOf(job.campaign.brand)}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="subt-brand-name">{job.campaign.brand}</div>
                  <div className="subt-brand-sub">{job.campaign.targetNiches[0] ?? ''}</div>
                </div>
              </div>

              <div className="subt-cell subt-platform">
                <div>{platform}</div>
                <div className="subt-due">{L('กำหนดส่ง', 'Due')}: <strong>{formatDay(job.deadline, lang)}</strong></div>
              </div>

              <div className="subt-cell subt-status">
                {jobStatusPill(job, L)}
                <ProgressBar job={job} />
              </div>

              <div className="subt-cell subt-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setContactJobId(job.engagement.id)}>
                  <MessageIcon /> {L('ติดต่อแบรนด์', 'Contact Brand')}
                  {unread > 0 && <span className="nav-badge num" style={{ marginLeft: 2 }}>{unread}</span>}
                </button>
                <button type="button" className="btn btn-brand btn-sm" onClick={() => setOpenJobId(job.engagement.id)}>
                  {job.state === 'draft_needed' || job.state === 'revision' ? L('ส่งงาน', 'Submit') : L('รายละเอียด', 'Details')}
                </button>
              </div>
            </div>
          );
        })}

        {list.length === 0 && (
          <div className="subt-empty">
            {jobs.length === 0
              ? L('ยังไม่มีงาน ตอบรับคำเชิญหรือขอเข้าร่วมแคมเปญเพื่อเริ่ม', 'No jobs yet. Accept an invite or request to join a campaign to start.')
              : L('ไม่มีงานในหมวดนี้', 'No jobs in this status')}
          </div>
        )}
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
