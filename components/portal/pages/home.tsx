'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal, type Job } from '@/lib/portal/use-portal';
import { useBalance, useLeaderboard } from '@/lib/portal/queries';
import { CreatorShell } from '../shell';
import { AiScanButton } from '../ai-scan';
import { JobModal, MessagesModal, jobStatusPill } from '../modals';
import { EarningsIcon, InviteIcon, RankIcon, SubmissionIcon } from '../icons';
import { Empty, KpiCard, Pill, SectionHead, baht, compactNumber, cx, formatDay, initialsOf } from '../ui';

type CalEvent = { key: string; date: string; label: string; color: 'blue' | 'green' | 'pink' | 'purple' | 'amber'; onClick: () => void };

const DOW = { th: ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'], en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] };
const MONTHS = {
  th: ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const MONTHS_SHORT = {
  th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const toKey = (value?: string | null) => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayKey(date);
};

function daysUntil(dateKey?: string) {
  if (!dateKey) return null;
  const due = new Date(`${dateKey.slice(0, 10)}T23:59:59`);
  return Math.ceil((due.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

export function CreatorHome() {
  const L = useL();
  const { lang } = useLanguage();
  const router = useRouter();
  const portal = usePortal();
  const { data: board } = useLeaderboard();
  const { data: money } = useBalance();
  const [openJobId, setOpenJobId] = useState<string | null>(null);
  const [contactJob, setContactJob] = useState<Job | null>(null);
  const today = new Date();
  const [cal, setCal] = useState({ y: today.getFullYear(), m: today.getMonth() });

  const openJob = portal.jobs.find(job => job.engagement.id === openJobId) ?? null;
  const setOpenJob = (job: Job | null) => setOpenJobId(job?.engagement.id ?? null);
  const me = board?.me;
  const available = money?.balance.available ?? 0;
  const activeJobs = portal.activeJobs;
  const dueSoon = activeJobs
    .map(job => daysUntil(job.deadline))
    .filter((days): days is number => days !== null && days >= 0)
    .sort((a, b) => a - b)[0];

  const events = useMemo(() => {
    const list: CalEvent[] = [];
    for (const job of portal.jobs) {
      const open = () => setOpenJob(job);
      if (job.state !== 'done') {
        const due = toKey(job.deadline);
        if (due) {
          list.push({
            key: `due-${job.engagement.id}`,
            date: due,
            label: `${job.state === 'revision' ? L('ส่งแก้', 'Revise') : job.state === 'in_review' ? L('รอตรวจ', 'In review') : L('กำหนดส่ง', 'Due')} — ${job.campaign.brand}`,
            color: job.state === 'revision' ? 'pink' : job.state === 'in_review' ? 'blue' : 'pink',
            onClick: open,
          });
        }
        const start = toKey(job.campaign.startDate);
        if (start && start !== due) list.push({ key: `start-${job.engagement.id}`, date: start, label: `${L('เริ่ม', 'Starts')} — ${job.campaign.brand}`, color: 'green', onClick: open });
      } else {
        const approved = toKey(job.latest?.approvedAt ?? job.latest?.reviewedAt);
        if (approved) list.push({ key: `done-${job.engagement.id}`, date: approved, label: `${L('ปิดงาน', 'Approved')} — ${job.campaign.brand}`, color: 'purple', onClick: open });
      }
    }
    for (const { engagement, campaign } of portal.invites) {
      const due = toKey(campaign.deadline ?? campaign.endDate);
      if (due) list.push({ key: `invite-${engagement.id}`, date: due, label: `${L('คำเชิญ', 'Invite')} — ${campaign.brand}`, color: 'purple', onClick: () => router.push('/invites') });
    }
    for (const withdrawal of money?.withdrawals ?? []) {
      const when = toKey(withdrawal.processed_at ?? withdrawal.requested_at);
      if (!when || withdrawal.status === 'rejected') continue;
      list.push({
        key: `payout-${withdrawal.id}`,
        date: when,
        label: `${withdrawal.status === 'paid' ? L('โอนแล้ว', 'Paid') : L('ขอถอน', 'Withdrawal')} ${baht(withdrawal.net_amount)}`,
        color: 'amber',
        onClick: () => router.push('/revenue'),
      });
    }
    return list;
  }, [portal.jobs, portal.invites, money?.withdrawals, L, router]);

  const { y, m } = cal;
  const firstDow = (new Date(y, m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const cells: { d: number; out: boolean; key?: string }[] = [];
  for (let i = firstDow - 1; i >= 0; i -= 1) cells.push({ d: prevDays - i, out: true });
  for (let d = 1; d <= daysInMonth; d += 1) cells.push({ d, out: false, key: dayKey(new Date(y, m, d)) });
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= trailing; d += 1) cells.push({ d, out: true });
  const todayKey = dayKey(today);
  const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;
  const monthEvents = events.filter(event => event.date.startsWith(monthPrefix)).sort((a, b) => a.date.localeCompare(b.date));
  const isCurrentMonth = y === today.getFullYear() && m === today.getMonth();
  const shiftMonth = (delta: number) => setCal(current => {
    const date = new Date(current.y, current.m + delta, 1);
    return { y: date.getFullYear(), m: date.getMonth() };
  });

  const order = { revision: 0, draft_needed: 1, in_review: 2, done: 3 } as const;
  const queue = [...activeJobs].sort((a, b) => order[a.state] - order[b.state] || (a.deadline ?? '').localeCompare(b.deadline ?? ''));

  const nextTier = portal.rankState.nextRank;
  const tierPct = portal.rankState.rankProgressPercentage;
  const firstName = portal.displayName.split(/[\s(]/)[0] || portal.displayName;
  const weakest = me ? (Object.entries({
    profile: me.parts.profile,
    onTime: me.parts.onTime ?? 0,
    quality: me.parts.quality ?? 0,
    consistency: me.parts.consistency,
  }) as [string, number][]).sort((a, b) => a[1] - b[1])[0]?.[0] : null;
  const boostText: Record<string, [string, string]> = {
    profile: ['เติมโปรไฟล์ให้ครบ เชื่อมบัญชี TikTok / Instagram และสแกน AI Insights เพื่อเพิ่มคะแนนส่วนโปรไฟล์', 'Complete your profile, connect TikTok / Instagram and scan AI Insights to raise your profile score.'],
    onTime: ['ส่งผลงานก่อนกำหนดส่งของแต่ละแคมเปญ คะแนนส่งตรงเวลามีน้ำหนักมากที่สุด (30%)', 'Submit before each campaign deadline — on-time delivery carries the most weight (30%).'],
    quality: ['อ่านบรีฟและ Do\'s & Don\'ts ให้ครบก่อนส่ง เพื่อให้ผ่านการตรวจตั้งแต่ครั้งแรก', "Check the brief and Do's & Don'ts before submitting so it passes on the first review."],
    consistency: ['ส่งผลงานอย่างน้อยสัปดาห์ละ 1 ชิ้น เพื่อเพิ่มคะแนนความสม่ำเสมอ', 'Submit at least one piece of content every week to raise your consistency score.'],
  };

  return (
    <CreatorShell page="home">
      <div className="kpi-v2-grid-4" style={{ marginBottom: 18 }}>
        <KpiCard
          label={L('งานที่กำลังทำ', 'Active Jobs')}
          icon={<SubmissionIcon size={16} />}
          value={activeJobs.length}
          trend={activeJobs.some(job => job.state === 'revision') ? { value: L('ต้องแก้ไข', 'Revision'), tone: 'down' } : null}
          sub={dueSoon !== undefined ? L(`ใกล้ส่งสุดในอีก ${dueSoon} วัน`, `Next due in ${dueSoon} day${dueSoon === 1 ? '' : 's'}`) : L('ไม่มีงานใกล้กำหนดส่ง', 'Nothing due soon')}
          onClick={() => router.push('/submissions')}
        />
        <KpiCard
          label={L('คำเชิญรอตอบรับ', 'Pending Invites')}
          icon={<InviteIcon size={16} />}
          value={portal.invites.length}
          trend={portal.invites.length > 0 ? { value: L('ใหม่', 'New'), tone: 'up' } : null}
          sub={portal.invites.length > 0 ? L('ตอบรับเพื่อเริ่มงาน', 'Respond to start the job') : L('ยังไม่มีคำเชิญใหม่', 'No new invites')}
          onClick={() => router.push('/invites')}
        />
        <KpiCard
          label={L('ยอดพร้อมถอน', 'Withdrawable')}
          icon={<EarningsIcon size={16} />}
          value={money ? baht(available) : '—'}
          sub={money ? L(`รอปิดงานอีก ${baht(money.balance.pending)}`, `${baht(money.balance.pending)} pending in active jobs`) : L('กำลังโหลด…', 'Loading…')}
          onClick={() => router.push('/revenue')}
        />
        <KpiCard
          label={L('คะแนนความพร้อม', 'Readiness Score')}
          icon={<RankIcon size={16} />}
          value={me ? `${me.score}/100` : '—'}
          trend={me ? { value: `#${me.rank}`, tone: 'up' } : null}
          sub={me && board ? L(`จากครีเอเตอร์ทั้งหมด ${board.total} คน`, `Out of ${board.total} creators`) : L('กำลังคำนวณ…', 'Calculating…')}
          onClick={() => router.push('/leaderboard')}
        />
      </div>

      <div className="home-grid">
        <div className="home-left">
          <div className="card">
            <SectionHead
              title={L('ตารางปฏิทินงาน', 'Work Schedule')}
              sub={L('คลิกที่แถบงานเพื่อเปิดดูบรีฟหรือส่งงานได้ทันที', 'Click any schedule bar to open the job details')}
            >
              <div className="cal-controls">
                {!isCurrentMonth && (
                  <button type="button" className="cal-today" onClick={() => setCal({ y: today.getFullYear(), m: today.getMonth() })}>{L('วันนี้', 'Today')}</button>
                )}
                <div className="cal-switch">
                  <button type="button" onClick={() => shiftMonth(-1)} aria-label={L('เดือนก่อนหน้า', 'Previous month')}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
                  </button>
                  <span className="cal-switch-label" aria-live="polite">{MONTHS[lang][m]} {lang === 'th' ? y + 543 : y}</span>
                  <button type="button" onClick={() => shiftMonth(1)} aria-label={L('เดือนถัดไป', 'Next month')}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                </div>
              </div>
            </SectionHead>
            <div className="cal-wrap">
              <div className="cal-grid">
                {DOW[lang].map(day => <div key={day} className="cal-dow">{day}</div>)}
                {cells.map((cell, index) => {
                  const cellEvents = cell.key ? monthEvents.filter(event => event.date === cell.key) : [];
                  const isToday = cell.key === todayKey;
                  const tag = cell.out ? '' : isToday ? L('วันนี้', 'Today') : cellEvents.length ? L('มีกำหนด', 'Due') : '';
                  return (
                    <div key={`${index}-${cell.d}`} className={cx('cal-cell', cell.out && 'outside', isToday && 'today')}>
                      <div className="cal-cell-head">
                        <span className="cal-day-num num">{cell.d}</span>
                        {tag && <span className={cx('cal-tag-mini', cellEvents.length > 0 && 'ok')}>• {tag}</span>}
                      </div>
                      {cellEvents.map(event => (
                        <button key={event.key} type="button" className={cx('cal-ev', event.color)} onClick={event.onClick} title={event.label}>{event.label}</button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="cal-mob-list">
              {monthEvents.length ? monthEvents.map(event => (
                <button key={event.key} type="button" className="cal-mob-item" onClick={event.onClick}>
                  <span className={cx('cal-mob-dot', event.color)} />
                  <span className="cal-mob-date num">{Number(event.date.slice(8, 10))} {MONTHS_SHORT[lang][m]}</span>
                  <span className="cal-mob-lbl">{event.label}</span>
                  <span style={{ color: 'var(--cp-muted)', fontSize: 12 }}>→</span>
                </button>
              )) : <div className="cal-mob-empty">{L('ไม่มีกำหนดงานในเดือนนี้', 'No scheduled jobs in this month')}</div>}
            </div>
          </div>

          <div className="card">
            <SectionHead
              title={`${L('รายการที่ต้องดำเนินการด่วน', 'Priority Action Queue')} (${queue.length + portal.invites.length})`}
              sub={L('งานที่ใกล้ถึงกำหนดส่งหรือรอการตอบรับจากคุณ', 'Jobs approaching deadline or awaiting your response')}
            >
              <Link href="/submissions" className="btn btn-outline btn-sm">{L('ดูทั้งหมด', 'View All')}</Link>
            </SectionHead>
            <div className="urgent-list">
              {queue.length === 0 && portal.invites.length === 0 && (
                <Empty>{L('ไม่มีงานค้าง ลองดูแคมเปญที่เปิดรับอยู่', 'Nothing waiting on you. Browse open campaigns.')}</Empty>
              )}
              {queue.map(job => (
                <div
                  key={job.engagement.id}
                  className="urgent-row clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpenJob(job)}
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOpenJob(job); } }}
                >
                  <div className="urgent-info">
                    <div className="urgent-meta">
                      <span>{job.campaign.brand}</span>
                      {jobStatusPill(job, L)}
                    </div>
                    <div className="urgent-title">{job.campaign.title}</div>
                    <div className="urgent-sub">
                      {L('กำหนดส่ง', 'Due')}: {formatDay(job.deadline, lang)} • {job.campaign.targetPlatforms.slice(0, 2).join(' / ')}{job.fee ? ` • ${baht(job.fee)}` : ''}
                    </div>
                  </div>
                  <span className="urgent-chev" aria-hidden="true">›</span>
                </div>
              ))}
              {portal.invites.slice(0, 3).map(({ engagement, campaign }) => (
                <div
                  key={engagement.id}
                  className="urgent-row clickable"
                  role="link"
                  tabIndex={0}
                  onClick={() => router.push('/invites')}
                  onKeyDown={event => { if (event.key === 'Enter') router.push('/invites'); }}
                >
                  <div className="urgent-info">
                    <div className="urgent-meta">
                      <span>{campaign.brand}</span>
                      <Pill tone="blue" dot>{L('คำเชิญใหม่', 'New Invite')}</Pill>
                    </div>
                    <div className="urgent-title">{campaign.title}</div>
                    <div className="urgent-sub">
                      {L('กำหนดส่ง', 'Due')}: {formatDay(campaign.deadline ?? campaign.endDate, lang)}{engagement.fee ? ` • ${baht(engagement.fee)}` : ''}
                    </div>
                  </div>
                  <span className="urgent-chev" aria-hidden="true">›</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="home-right">
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div className="avatar" style={{ width: 46, height: 46, fontSize: 15 }}>{initialsOf(portal.displayName)}</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{L(`สวัสดี, ${firstName}`, `Hello, ${firstName}`)}</div>
              </div>
            </div>
            {nextTier ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  <span>{L('ความคืบหน้าสู่', 'Progress to')} {nextTier}</span>
                  <span style={{ color: 'var(--brand)' }} className="num">{tierPct}%</span>
                </div>
                <div className="prog-track" style={{ marginBottom: 14 }}><div className="prog-fill" style={{ width: `${tierPct}%` }} /></div>
              </>
            ) : (
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 14 }}>{L('คุณอยู่ระดับสูงสุดแล้ว', 'You are at the top tier')}</div>
            )}
            <div className="mini-stats-3" style={{ marginBottom: 14 }}>
              <div><div className="v num">{compactNumber(portal.followers)}</div><div className="l">{L('ผู้ติดตาม', 'Followers')}</div></div>
              <div><div className="v num" style={{ color: 'var(--brand)' }}>{portal.creator?.engagementRate ? `${Number(portal.creator.engagementRate).toFixed(1)}%` : '—'}</div><div className="l">{L('ER เฉลี่ย', 'Avg ER')}</div></div>
              <div><div className="v num">{money ? baht(available) : '—'}</div><div className="l">{L('ถอนได้', 'Available')}</div></div>
            </div>
            <AiScanButton className="w-full" />
          </div>

          <div className="card">
            <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 6 }}>{L('วิธีเพิ่มคะแนนความพร้อมเร็วที่สุด', 'Fastest Readiness Boost')}</div>
            <div style={{ fontSize: 12, color: 'var(--cp-muted)', marginBottom: 12 }}>
              {weakest ? L(boostText[weakest][0], boostText[weakest][1]) : L('กำลังคำนวณคะแนน…', 'Calculating your score…')}
            </div>
            <Link href="/leaderboard" className="btn btn-outline btn-sm" style={{ width: '100%' }}>{L('ดูรายละเอียดกระดานอันดับ', 'View Leaderboard Details')}</Link>
          </div>
        </div>
      </div>

      <JobModal job={openJob} portal={portal} onClose={() => setOpenJob(null)} onContact={job => { setOpenJob(null); setContactJob(job); }} />
      <MessagesModal
        campaign={contactJob ? { id: contactJob.campaign.id, brand: contactJob.campaign.brand, title: contactJob.campaign.title } : null}
        side="creator"
        onClose={() => setContactJob(null)}
      />
    </CreatorShell>
  );
}
