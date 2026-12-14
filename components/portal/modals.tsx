'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { getApi, postApi } from '@/lib/api-client';
import { useLanguage, useL } from '@/lib/language-context';
import { SUPPORTED_SUBMISSION_PLATFORMS, normalizeSubmissionStatus, type SubmissionPlatform } from '@/lib/creator-performance';
import { hasSupabaseConfig, isValidUuid } from '@/lib/supabase-data';
import { useInvalidatePortal } from '@/lib/portal/queries';
import type { Campaign } from '@/lib/mock-data';
import type { Job, Portal } from '@/lib/portal/use-portal';
import { CheckIcon, CopyIcon, ExternalIcon, MessageIcon } from './icons';
import { Modal, Notice, Pill, baht, cx, formatDay, timeAgo, useToast } from './ui';

const CONTENT_TYPES = ['Reel', 'Short video', 'Carousel', 'Story', 'Video', 'Post'];

/** The brief: key facts, messages, do's and don'ts, hashtags. */
export function BriefDetails({ campaign, fee }: { campaign: Campaign; fee?: number }) {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const hashtags = [...(campaign.hashtags ?? []), ...(campaign.mentions ?? [])].join(' ');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hashtags);
      toast(L('คัดลอกแฮชแท็กแล้ว', 'Hashtags copied'));
    } catch {
      toast(L('คัดลอกไม่สำเร็จ', 'Could not copy'));
    }
  };
  return (
    <div>
      <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 12 }}>{campaign.description}</p>
      {campaign.briefReady === false && (
        <Notice tone="info">{L('แบรนด์ยังเขียนบรีฟไม่เสร็จ รายละเอียดจะขึ้นที่นี่เมื่อพร้อม', 'The brand is still finishing this brief. Details will appear here when it is ready.')}</Notice>
      )}
      <div className="brief-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        <div className="brief-box"><div className="l">{L('แบรนด์', 'Brand')}</div><div className="v">{campaign.brand}</div></div>
        <div className="brief-box"><div className="l">{L('กำหนดส่งงาน', 'Deadline')}</div><div className="v">{formatDay(campaign.deadline ?? campaign.endDate, lang)}</div></div>
        <div className="brief-box"><div className="l">{L('แพลตฟอร์ม', 'Platforms')}</div><div className="v" style={{ fontSize: 12 }}>{campaign.targetPlatforms.join(', ')}</div></div>
        <div className="brief-box"><div className="l">{L('ค่าตอบแทน', 'Fee')}</div><div className="v">{fee ? baht(fee) : campaign.budget ? baht(campaign.budget) : L('รอแบรนด์กำหนด', 'Set by brand')}</div></div>
      </div>
      {campaign.targetAudience && (
        <p style={{ fontSize: 12.5, color: 'var(--text-2)', marginBottom: 12 }}><strong>{L('กลุ่มเป้าหมาย', 'Audience')}:</strong> {campaign.targetAudience}</p>
      )}
      {(campaign.keyMessages?.length ?? 0) > 0 && (
        <div style={{ marginBottom: 12 }}>
          <strong style={{ fontSize: 13 }}>{L('จุดขายสำคัญที่ต้องสื่อสาร', 'Key Selling Points')}</strong>
          <ul style={{ paddingLeft: 18, marginTop: 4, fontSize: 12.5, color: 'var(--text-2)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {campaign.keyMessages?.map(point => <li key={point}>{point}</li>)}
          </ul>
        </div>
      )}
      {((campaign.brandRulesDo?.length ?? 0) > 0 || (campaign.brandRulesDont?.length ?? 0) > 0) && (
        <div className="dos-donts">
          <div className="do-box">
            <strong style={{ color: 'var(--green-dark)', fontSize: 12.5 }}>Do&apos;s ({L('สิ่งที่ควรทำ', 'Must Include')})</strong>
            <ul>{(campaign.brandRulesDo ?? []).map(item => <li key={item}>{item}</li>)}</ul>
          </div>
          <div className="dont-box">
            <strong style={{ color: 'var(--red)', fontSize: 12.5 }}>Don&apos;ts ({L('ข้อห้าม', 'Avoid')})</strong>
            <ul>{(campaign.brandRulesDont ?? []).map(item => <li key={item}>{item}</li>)}</ul>
          </div>
        </div>
      )}
      {campaign.cta && <p style={{ fontSize: 12.5, marginBottom: 12 }}><strong>CTA:</strong> {campaign.cta}</p>}
      {hashtags && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, marginBottom: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--brand)' }}>{hashtags}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void copy()}><CopyIcon /> {L('คัดลอกแฮชแท็ก', 'Copy Hashtags')}</button>
        </div>
      )}
      {(campaign.posterImages?.length ?? 0) > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {campaign.posterImages?.map(src => (
            <a key={src} href={src} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--border)' }} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

const STEP_TITLES = [
  { th: 'รับงาน & บรีฟ', en: 'Brief & Accept' },
  { th: 'ส่งผลงาน', en: 'Submit Content' },
  { th: 'แบรนด์ตรวจผลงาน', en: 'Brand Review' },
  { th: 'ปิดงาน & รับเงิน', en: 'Completed' },
];

export function jobStatusPill(job: Job, L: (th: string, en: string) => string) {
  if (job.state === 'revision') return <Pill tone="red" dot>{L('ต้องแก้ไข', 'Revision Needed')}</Pill>;
  if (job.state === 'draft_needed') return <Pill tone="brand" dot>{L('รอส่งผลงาน', 'Content Needed')}</Pill>;
  if (job.state === 'in_review') return <Pill tone="amber" dot>{L('รอแบรนด์ตรวจ', 'In Review')}</Pill>;
  return <Pill tone="green" dot>{L('เสร็จสิ้น', 'Completed')}</Pill>;
}

/** The 4-step job wizard: brief, submit content, review, done. */
export function JobModal({ job, portal, onClose, onContact }: { job: Job | null; portal: Portal; onClose: () => void; onContact: (job: Job) => void }) {
  const L = useL();
  const { lang } = useLanguage();
  const toast = useToast();
  const invalidate = useInvalidatePortal();
  const [viewStep, setViewStep] = useState<number | null>(null);
  const [platform, setPlatform] = useState<SubmissionPlatform>('TikTok');
  const [contentType, setContentType] = useState('Short video');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setViewStep(null);
    setUrl('');
    setNote('');
    setError('');
    const preferred = job?.campaign.targetPlatforms.find(item => (SUPPORTED_SUBMISSION_PLATFORMS as readonly string[]).includes(item));
    setPlatform((preferred as SubmissionPlatform | undefined) ?? 'TikTok');
  }, [job?.engagement.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!job) return null;
  const currentStep = job.step;
  const active = viewStep ?? currentStep;
  const viewingPast = active < currentStep;
  const pct = job.state === 'done' ? 100 : job.state === 'in_review' ? 75 : job.state === 'revision' ? 45 : 35;
  const feedback = job.latest && ['needs_changes', 'rejected'].includes(normalizeSubmissionStatus(job.latest.status))
    ? job.latest.staffFeedback || job.latest.reviewNotes || job.latest.rejectedReason || ''
    : '';

  const submit = async () => {
    setError('');
    const link = url.trim();
    if (!/^https?:\/\/\S+$/i.test(link)) {
      setError(L('กรุณาวางลิงก์โพสต์ที่ขึ้นต้นด้วย https://', 'Paste the post link starting with https://'));
      return;
    }
    if (!portal.creator) return;
    if (hasSupabaseConfig() && !isValidUuid(job.campaign.id)) {
      setError(L('แคมเปญนี้ไม่ถูกต้อง', 'This campaign is not valid.'));
      return;
    }
    setBusy(true);
    try {
      await portal.addSubmission({
        creatorId: portal.creator.id,
        campaignId: job.campaign.id,
        engagementId: job.engagement.id,
        title: `${platform} ${contentType}`,
        link,
        contentUrl: link,
        contentType,
        platform,
        notes: note.trim() || `Submitted for ${job.campaign.title}`,
      });
      void invalidate('leaderboard');
      toast(L('ส่งผลงานให้แบรนด์ตรวจแล้ว', 'Content sent for review'));
      setViewStep(null);
      setUrl('');
      setNote('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : L('ส่งไม่สำเร็จ ลองอีกครั้ง', 'Could not submit. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const backToCurrent = (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <button type="button" className="btn btn-brand btn-sm" onClick={() => setViewStep(null)}>
        {L(`กลับไปขั้นตอนปัจจุบัน (ขั้นที่ ${currentStep})`, `Back to Current Step (${currentStep})`)} →
      </button>
    </div>
  );

  let body: React.ReactNode;
  if (active === 1) {
    body = (
      <>
        <BriefDetails campaign={job.campaign} fee={job.fee} />
        {viewingPast ? backToCurrent : null}
      </>
    );
  } else if (active === 2) {
    body = (
      <>
        {feedback && (
          <div className="fb-card">
            <strong style={{ color: 'var(--red)', fontSize: 13 }}>{L(`ฟีดแบ็กจากแบรนด์ (${job.campaign.brand})`, `Brand Feedback (${job.campaign.brand})`)}</strong>
            <div className="fb-item">
              <span className="fb-ts">{timeAgo(job.latest?.reviewedAt, lang)}</span>
              <span>{feedback}</span>
            </div>
          </div>
        )}
        {viewingPast ? (
          <>
            <div className="brief-box" style={{ marginBottom: 14 }}>
              <div className="l">{L('ลิงก์ผลงานที่ส่งแล้ว', 'Submitted content link')}</div>
              <div className="v" style={{ fontSize: 12.5, wordBreak: 'break-all' }}>{job.latest?.contentUrl || job.latest?.link || '—'}</div>
            </div>
            {backToCurrent}
          </>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
              <div className="field">
                <label htmlFor="job-platform">{L('แพลตฟอร์ม', 'Platform')}</label>
                <select id="job-platform" className="input" value={platform} onChange={event => setPlatform(event.target.value as SubmissionPlatform)}>
                  {SUPPORTED_SUBMISSION_PLATFORMS.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="job-type">{L('ประเภทผลงาน', 'Content type')}</label>
                <select id="job-type" className="input" value={contentType} onChange={event => setContentType(event.target.value)}>
                  {CONTENT_TYPES.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="job-url">{L(`ลิงก์โพสต์ (${platform})`, `Post link (${platform})`)}</label>
              <input id="job-url" className="input" value={url} onChange={event => setUrl(event.target.value)} placeholder={platform === 'Instagram' ? 'https://www.instagram.com/reel/...' : platform === 'TikTok' ? 'https://www.tiktok.com/@you/video/...' : 'https://www.facebook.com/...'} />
            </div>
            <div className="field">
              <label htmlFor="job-note">{L('ข้อความถึงผู้ตรวจ (ไม่บังคับ)', 'Note for the reviewer (optional)')}</label>
              <textarea id="job-note" className="input" rows={2} value={note} onChange={event => setNote(event.target.value)} />
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void submit()}>
                {busy ? L('กำลังส่ง…', 'Sending…') : job.state === 'revision' ? L('ส่งผลงานที่แก้ไขแล้ว', 'Submit Revised Content') : L('ส่งผลงานให้แบรนด์ตรวจ', 'Submit for Review')}
              </button>
              <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setViewStep(1)}>
                {L('ทวนบรีฟ (ขั้นที่ 1)', 'Review Brief (Step 1)')}
              </button>
            </div>
          </>
        )}
      </>
    );
  } else if (active === 3) {
    body = (
      <>
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--amber-soft)', border: '1px solid #fde68a', color: '#92400e', fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
          {viewingPast
            ? L('แบรนด์ตรวจผลงานนี้แล้ว', 'The brand reviewed this content.')
            : L('ส่งผลงานแล้ว รอแบรนด์ตรวจ เราจะแจ้งเตือนเมื่อมีผล', 'Content submitted. Waiting for the brand to review — we will notify you.')}
        </div>
        <div className="brief-box" style={{ marginBottom: 14 }}>
          <div className="l">{L('ลิงก์ผลงานที่ส่ง', 'Submitted link')} · {formatDay(job.latest?.submissionDate ?? job.latest?.submittedAt, lang)}</div>
          <div className="v" style={{ fontSize: 12.5, wordBreak: 'break-all' }}>
            {job.latest?.contentUrl || job.latest?.link ? (
              <a href={job.latest?.contentUrl || job.latest?.link} target="_blank" rel="noreferrer" style={{ color: 'var(--brand)' }}>{job.latest?.contentUrl || job.latest?.link}</a>
            ) : '—'}
          </div>
        </div>
        {viewingPast ? backToCurrent : (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setViewStep(1)}>{L('ทวนบรีฟ & แฮชแท็ก', 'Brief & Hashtags')}</button>
          </div>
        )}
      </>
    );
  } else {
    body = (
      <>
        <div style={{ padding: 16, borderRadius: 14, background: 'var(--green-soft)', border: '1px solid #bbf7d0', marginBottom: 14 }}>
          <strong style={{ color: 'var(--green-dark)', fontSize: 14.5 }}>{L('ปิดงานและอนุมัติเรียบร้อยแล้ว', 'Work Approved & Completed')}</strong>
          <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>
            {L('ผลงานถูกย้ายไปเก็บในเมนูผลงานที่อนุมัติแล้ว และค่าตอบแทนเข้ากระเป๋ารายได้', 'Archived in Approved Works and the fee was added to Earnings.')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/approved-content" className="btn btn-dark btn-sm">{L('ไปดูผลงานที่อนุมัติแล้ว', 'View Approved Works')}</Link>
          <Link href="/revenue" className="btn btn-outline btn-sm">{L('ดูรายได้', 'View Earnings')}</Link>
        </div>
      </>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={(
        <div>
          <div style={{ fontSize: 12, color: 'var(--brand)', fontWeight: 700 }}>{job.campaign.brand}{job.fee ? ` • ${baht(job.fee)}` : ''}</div>
          <div className="modal-title">{job.campaign.title}</div>
        </div>
      )}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
        <span>{L('ความคืบหน้างาน', 'Job Progress')}</span><span style={{ color: 'var(--brand)' }} className="num">{pct}%</span>
      </div>
      <div className="prog-track" style={{ marginBottom: 18 }}><div className="prog-fill" style={{ width: `${pct}%` }} /></div>
      <div className="wiz-grid">
        <div className="wiz-steps" aria-label={L('ขั้นตอน', 'Progress steps')}>
          {STEP_TITLES.map((title, index) => {
            const n = index + 1;
            const done = job.state === 'done' || currentStep > n;
            const isActive = currentStep === n && job.state !== 'done';
            const locked = n > currentStep;
            return (
              <div key={n} className={cx('wiz-step', done && 'done', isActive && 'active', locked && 'locked', !locked && 'clickable', active === n && 'viewing')}>
                <button type="button" className="wiz-step-dot" disabled={locked} onClick={() => setViewStep(n === currentStep ? null : n)} title={`${n}. ${L(title.th, title.en)}`}>
                  {done ? <CheckIcon size={12} /> : n}
                </button>
              </div>
            );
          })}
        </div>
        <div className="wiz-hint">{L('คลิกที่จุดขั้นตอนที่ผ่านแล้วเพื่อย้อนดูบรีฟหรือข้อมูลที่ส่งไว้', 'Click any completed step dot to review the brief or submitted links')}</div>
        <div>
          <div className="wiz-current-head">
            <Pill tone={active === 4 || viewingPast ? 'green' : 'brand'}>{L(`ขั้นตอนที่ ${active} / 4`, `Step ${active} / 4`)}</Pill>
            <span className="wiz-current-title">{L(STEP_TITLES[active - 1].th, STEP_TITLES[active - 1].en)}</span>
            {viewingPast && <Pill tone="gray" className="ml-auto">{L('กำลังดูย้อนหลัง', 'Viewing History')}</Pill>}
            <button type="button" className="btn btn-soft btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onContact(job)}>
              <MessageIcon /> {L('ติดต่อแบรนด์', 'Contact Brand')}
            </button>
          </div>
          {body}
        </div>
      </div>
    </Modal>
  );
}

type Message = { id: string; sender_role: 'creator' | 'brand'; body: string; created_at: string };

/**
 * Contact Brand thread. `side` is who is looking: the creator (creatorId is
 * then their own) or the brand (creatorId is the creator they are talking to).
 */
export function MessagesModal({ campaign, creatorId, side, onClose, title }: {
  campaign: { id: string; brand: string; title: string } | null;
  creatorId?: string;
  side: 'creator' | 'brand';
  onClose: () => void;
  title?: string;
}) {
  const L = useL();
  const { lang } = useLanguage();
  const invalidate = useInvalidatePortal();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const query = campaign ? `campaignId=${encodeURIComponent(campaign.id)}${creatorId && side === 'brand' ? `&creatorId=${encodeURIComponent(creatorId)}` : ''}` : '';

  useEffect(() => {
    if (!campaign) return;
    let alive = true;
    setMessages(null);
    setError('');
    const load = () => getApi<{ messages: Message[] }>(`/api/portal/messages?${query}`)
      .then(result => { if (alive) setMessages(result.messages); })
      .catch(loadError => { if (alive) setError(loadError instanceof Error ? loadError.message : 'Could not load messages.'); });
    void load().then(() => invalidate('threads'));
    const timer = setInterval(() => void load(), 15_000);
    return () => { alive = false; clearInterval(timer); };
  }, [campaign?.id, query]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages?.length]);

  if (!campaign) return null;

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError('');
    try {
      const result = await postApi<{ message: Message }>('/api/portal/messages', { campaignId: campaign.id, creatorId, body });
      setMessages(current => [...(current ?? []), result.message]);
      setText('');
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={title ?? `${L('ติดต่อแบรนด์', 'Contact Brand')} • ${campaign.brand}`}>
      <div style={{ fontSize: 12.5, color: 'var(--cp-muted)', marginBottom: 12 }}>{campaign.title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '46vh', overflowY: 'auto', padding: 4, marginBottom: 12 }}>
        {messages === null && !error && <div className="cal-mob-empty" style={{ display: 'block' }}>{L('กำลังโหลด…', 'Loading…')}</div>}
        {messages?.length === 0 && (
          <div className="cal-mob-empty" style={{ display: 'block' }}>
            {side === 'creator' ? L('ยังไม่มีข้อความ ถามแบรนด์เรื่องบรีฟหรือกำหนดส่งได้เลย', 'No messages yet. Ask the brand about the brief or schedule.') : L('ยังไม่มีข้อความ', 'No messages yet.')}
          </div>
        )}
        {messages?.map(message => {
          const mine = message.sender_role === side;
          return (
            <div key={message.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
              <div style={{
                padding: '9px 12px', borderRadius: 14, fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                background: mine ? 'var(--brand)' : 'var(--surface-2)', color: mine ? '#fff' : 'var(--text)',
              }}>
                {message.body}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--cp-muted)', marginTop: 3, textAlign: mine ? 'right' : 'left' }}>
                {(message.sender_role === 'brand' ? campaign.brand : L('ครีเอเตอร์', 'Creator'))} · {timeAgo(message.created_at, lang)}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="field" style={{ marginBottom: 10 }}>
        <label htmlFor="msg-text">{L('ข้อความ', 'Message')}</label>
        <textarea
          id="msg-text"
          className="input"
          rows={3}
          value={text}
          maxLength={4000}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void send(); }}
          placeholder={side === 'creator' ? L('สอบถามเพิ่มเติมเรื่องบรีฟหรือกำหนดส่ง...', 'Ask about brief details or schedule...') : L('ตอบครีเอเตอร์...', 'Reply to the creator...')}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>{L('ปิด', 'Close')}</button>
        <button type="button" className="btn btn-brand" disabled={busy || !text.trim()} onClick={() => void send()}>
          {busy ? L('กำลังส่ง…', 'Sending…') : L('ส่งข้อความ', 'Send Message')}
        </button>
      </div>
    </Modal>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--brand)', fontWeight: 700 }}>
      {children} <ExternalIcon />
    </a>
  );
}
