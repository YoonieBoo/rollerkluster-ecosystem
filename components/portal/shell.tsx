'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLanguage, useL } from '@/lib/language-context';
import { useUiStore } from '@/lib/ui-store';
import { usePortal, type Portal } from '@/lib/portal/use-portal';
import { normalizeSubmissionStatus } from '@/lib/creator-performance';
import {
  ApprovedIcon,
  BellIcon,
  CampaignIcon,
  EarningsIcon,
  HomeIcon,
  InviteIcon,
  MoreIcon,
  ProfileIcon,
  RankIcon,
  SignOutIcon,
  SubmissionIcon,
  TrainingIcon,
} from './icons';
import { Modal, Pill, TierPill, cx, initialsOf, timeAgo } from './ui';

export type PortalPage =
  | 'home' | 'campaigns' | 'invites' | 'submissions' | 'approved' | 'earnings' | 'leaderboard' | 'profile'
  | 'training' | 'notifications';

type Menu = { id: PortalPage; href: string; icon: (p: { size?: number }) => ReactNode; th: string; en: string; subTh: string; subEn: string };

export const MENUS: Menu[] = [
  { id: 'home', href: '/dashboard', icon: HomeIcon, th: 'หน้าแรก', en: 'Home', subTh: 'ภาพรวมงาน ตารางปฏิทิน และรายการด่วนวันนี้', subEn: "Overview, schedule calendar, and today's actions" },
  { id: 'campaigns', href: '/my-campaigns', icon: CampaignIcon, th: 'แคมเปญ', en: 'Campaigns', subTh: 'ค้นหาแคมเปญที่ตรงสไตล์และส่งคำขอเข้าร่วม', subEn: 'Discover campaigns and send join requests' },
  { id: 'invites', href: '/invites', icon: InviteIcon, th: 'คำเชิญ', en: 'Invites', subTh: 'คำเชิญส่วนตัวจากแบรนด์ที่เลือกคุณโดยตรง', subEn: 'Direct invitations from brands' },
  { id: 'submissions', href: '/submissions', icon: SubmissionIcon, th: 'ส่งเนื้อหา', en: 'Submissions', subTh: 'ติดตามสถานะ 4 ขั้นตอนและส่งเนื้อหาให้แบรนด์ตรวจ', subEn: 'Track 4-step milestones and submit content' },
  { id: 'approved', href: '/approved-content', icon: ApprovedIcon, th: 'ผลงานที่อนุมัติแล้ว', en: 'Approved Works', subTh: 'คลังผลงานที่ผ่านการอนุมัติ สถิติหลังโพสต์ และใบเสร็จ', subEn: 'Archive of approved brand works and metrics' },
  { id: 'earnings', href: '/revenue', icon: EarningsIcon, th: 'รายได้', en: 'Earnings', subTh: 'สรุปรายได้ กราฟแนวโน้ม และประวัติการโอนเงิน', subEn: 'Earnings dashboard, trends, and payout history' },
  { id: 'leaderboard', href: '/leaderboard', icon: RankIcon, th: 'กระดานอันดับ', en: 'Leaderboard', subTh: 'อันดับความพร้อมของครีเอเตอร์เรียงตามคะแนนความพร้อม', subEn: 'Creator readiness rankings' },
  { id: 'profile', href: '/profile', icon: ProfileIcon, th: 'โปรไฟล์', en: 'Profile', subTh: 'Media Kit สำหรับนำเสนอจุดขายให้แบรนด์', subEn: 'Creator Media Kit for brands' },
];

const EXTRA_MENUS: Menu[] = [
  { id: 'training', href: '/training', icon: TrainingIcon, th: 'การฝึกอบรม', en: 'Training', subTh: 'บทเรียนสำหรับครีเอเตอร์', subEn: 'Lessons for creators' },
  { id: 'notifications', href: '/notifications', icon: BellIcon, th: 'การแจ้งเตือน', en: 'Notifications', subTh: 'อัปเดตจากแบรนด์และทีมงาน', subEn: 'Updates from brands and the team' },
];

const ALL_MENUS = [...MENUS, ...EXTRA_MENUS];
const COLLAPSED_KEY = 'rk-portal-collapsed';
const SEEN_KEY = 'rk-portal-notifications-seen';

export type PortalNotification = {
  id: string;
  at: string;
  tone: 'brand' | 'green' | 'red' | 'amber' | 'blue';
  labelTh: string;
  labelEn: string;
  brand: string;
  textTh: string;
  textEn: string;
  href: string;
};

/** Notifications derived from real data: new invites and review results. */
export function buildNotifications(portal: Portal): PortalNotification[] {
  const items: PortalNotification[] = [];
  for (const { engagement, campaign } of portal.invites) {
    items.push({
      id: `invite-${engagement.id}`,
      at: engagement.createdAt,
      tone: 'blue',
      labelTh: 'คำเชิญใหม่', labelEn: 'New Invite',
      brand: campaign.brand,
      textTh: `เชิญคุณเข้าร่วม "${campaign.title}"`,
      textEn: `Invited you to "${campaign.title}"`,
      href: '/invites',
    });
  }
  for (const submission of portal.mySubmissions) {
    if (!submission.reviewedAt) continue;
    const campaign = portal.campaignById.get(submission.campaignId);
    const status = normalizeSubmissionStatus(submission.status);
    const feedback = submission.staffFeedback || submission.reviewNotes || submission.rejectedReason || '';
    if (status === 'approved') {
      items.push({
        id: `review-${submission.id}`, at: submission.reviewedAt, tone: 'green',
        labelTh: 'อนุมัติแล้ว', labelEn: 'Approved',
        brand: campaign?.brand ?? 'RollerKluster',
        textTh: `ผลงานใน "${campaign?.title ?? ''}" ได้รับการอนุมัติ`,
        textEn: `Your content for "${campaign?.title ?? ''}" was approved.`,
        href: '/approved-content',
      });
    } else if (status === 'needs_changes' || status === 'rejected') {
      items.push({
        id: `review-${submission.id}`, at: submission.reviewedAt, tone: 'red',
        labelTh: 'ต้องแก้ไข', labelEn: 'Revision Needed',
        brand: campaign?.brand ?? 'RollerKluster',
        textTh: feedback || `แบรนด์ขอให้แก้ไขผลงานใน "${campaign?.title ?? ''}"`,
        textEn: feedback || `The brand asked for changes on "${campaign?.title ?? ''}".`,
        href: '/submissions',
      });
    }
  }
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 30);
}

function useSeen() {
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    setSeen(Number(window.localStorage.getItem(SEEN_KEY) ?? 0) || 0);
  }, []);
  const markSeen = () => {
    const now = Date.now();
    window.localStorage.setItem(SEEN_KEY, String(now));
    setSeen(now);
  };
  return { seen, markSeen };
}

export function CreatorShell({ page, children, title }: { page: PortalPage; children: ReactNode; title?: { th: string; en: string } }) {
  const L = useL();
  const { lang, setLang } = useLanguage();
  const { signOut } = useUiStore();
  const portal = usePortal();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const { seen, markSeen } = useSeen();

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === '1');
  }, []);
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed(current => {
      window.localStorage.setItem(COLLAPSED_KEY, current ? '0' : '1');
      return !current;
    });
  };

  const notifications = useMemo(() => buildNotifications(portal), [portal]);
  const unread = notifications.filter(item => new Date(item.at).getTime() > seen).length;
  const inviteCount = portal.invites.length;
  const actionCount = portal.activeJobs.filter(job => job.state === 'draft_needed' || job.state === 'revision').length;
  const current = ALL_MENUS.find(menu => menu.id === page) ?? MENUS[0];
  const pageTitle = title ? L(title.th, title.en) : L(current.th, current.en);
  const pageSub = L(current.subTh, current.subEn);
  const initials = initialsOf(portal.displayName);

  const badgeFor = (id: PortalPage) => {
    if (id === 'invites' && inviteCount > 0) return <span className="nav-badge num">{inviteCount}</span>;
    if (id === 'submissions' && actionCount > 0) return <span className="nav-badge red num">{actionCount}</span>;
    return null;
  };

  const openInbox = () => { setInboxOpen(true); };
  const closeInbox = () => { setInboxOpen(false); markSeen(); };

  return (
    <div className="cp">
      <div className="app-shell">
          <aside className={cx('sidebar', collapsed && 'collapsed')}>
            <div className="sb-top">
              <Link href="/dashboard" className="brand-mark">
                <div className="brand-logo">RK</div>
                <div className="brand-text">
                  <div className="brand-name">RollerKluster</div>
                  <div className="brand-sub">Creator Portal</div>
                </div>
              </Link>
              <button type="button" className="collapse-btn" onClick={toggleCollapsed} title={L('ย่อ/ขยายเมนู', 'Toggle Sidebar')}>
                {collapsed ? '»' : '«'}
              </button>
            </div>
            <nav className="sb-nav">
              {MENUS.map(menu => {
                const Icon = menu.icon;
                return (
                  <Link key={menu.id} href={menu.href} className={cx('nav-item', page === menu.id && 'active')} data-tip={L(menu.th, menu.en)}>
                    <Icon />
                    <span className="nav-label">{L(menu.th, menu.en)}</span>
                    {badgeFor(menu.id)}
                  </Link>
                );
              })}
              <div style={{ height: 1, background: 'var(--border)', margin: '8px 4px' }} />
              {EXTRA_MENUS.map(menu => {
                const Icon = menu.icon;
                return (
                  <Link key={menu.id} href={menu.href} className={cx('nav-item', page === menu.id && 'active')} data-tip={L(menu.th, menu.en)}>
                    <Icon />
                    <span className="nav-label">{L(menu.th, menu.en)}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="sb-foot">
              <Link href="/profile" className="sb-user">
                <div className="avatar">{initials}</div>
                <div className="sb-user-meta">
                  <div className="sb-user-name">{portal.displayName}</div>
                  <div className="sb-user-handle">{portal.handle}</div>
                </div>
              </Link>
              <button type="button" className={cx('nav-item')} onClick={signOut} data-tip={L('ออกจากระบบ', 'Sign out')}>
                <SignOutIcon />
                <span className="nav-label">{L('ออกจากระบบ', 'Sign out')}</span>
              </button>
            </div>
          </aside>

          <div className="main-wrap">
            <header className="topbar">
              <Link href="/dashboard" className="mob-brand">
                <div className="brand-logo">RK</div>
                <div className="brand-text">
                  <div className="brand-name">RollerKluster</div>
                  <div className="brand-sub">Creator Portal</div>
                </div>
              </Link>
              <div className="tb-left">
                <div className="tb-title">{pageTitle}</div>
                <span className="tb-sep">/</span>
                <div className="tb-sub">{pageSub}</div>
              </div>
              <div className="tb-right">
                <div className="lang-pill">
                  <button type="button" className={cx('lang-btn', lang === 'th' && 'active')} onClick={() => setLang('th')}>TH</button>
                  <button type="button" className={cx('lang-btn', lang === 'en' && 'active')} onClick={() => setLang('en')}>EN</button>
                </div>
                <TierPill tier={portal.tier} />
                <button type="button" className="icon-btn" onClick={openInbox} aria-label={L('การแจ้งเตือน', 'Notifications')}>
                  <BellIcon />
                  {unread > 0 && <span className="notif-dot num">{unread > 9 ? '9+' : unread}</span>}
                </button>
                <Link href="/profile" className="avatar" title={L('โปรไฟล์', 'Profile')}>{initials}</Link>
              </div>
            </header>
            <main className="page-body">
              <div className="mob-page-head">
                <div className="mob-page-title">{pageTitle}</div>
                <div className="mob-page-sub">{pageSub}</div>
              </div>
              {children}
            </main>
          </div>

          <nav className="mobile-nav">
            {MENUS.slice(0, 4).map(menu => {
              const Icon = menu.icon;
              return (
                <Link key={menu.id} href={menu.href} className={cx('m-nav-btn', page === menu.id && 'active')}>
                  <Icon />
                  <span>{menu.id === 'submissions' ? L('ส่งเนื้อหา', 'Submit') : L(menu.th, menu.en)}</span>
                </Link>
              );
            })}
            <button type="button" className={cx('m-nav-btn', !MENUS.slice(0, 4).some(menu => menu.id === page) && 'active')} onClick={() => setMoreOpen(true)}>
              <MoreIcon />
              <span>{L('เพิ่มเติม', 'More')}</span>
            </button>
          </nav>

          {moreOpen && (
            <div className="sheet-backdrop open" onMouseDown={event => { if (event.target === event.currentTarget) setMoreOpen(false); }}>
              <div className="sheet-box">
                <div className="section-title" style={{ marginBottom: 12 }}>{L('เมนูเพิ่มเติม', 'More')}</div>
                {[...MENUS.slice(4), ...EXTRA_MENUS].map(menu => (
                  <button key={menu.id} type="button" className="sheet-item" onClick={() => { setMoreOpen(false); router.push(menu.href); }}>
                    <span>{L(menu.th, menu.en)}</span>
                    <span style={{ color: 'var(--cp-muted)' }}>→</span>
                  </button>
                ))}
                <button type="button" className="sheet-item" onClick={signOut}>
                  <span>{L('ออกจากระบบ', 'Sign out')}</span>
                </button>
              </div>
            </div>
          )}

          <Modal open={inboxOpen} title={L('การแจ้งเตือน', 'Notifications')} onClose={closeInbox}>
            {notifications.length === 0 ? (
              <div className="cal-mob-empty" style={{ display: 'block' }}>{L('ยังไม่มีการแจ้งเตือน', 'No notifications yet')}</div>
            ) : (
              <div className="inbox-list">
                {notifications.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className={cx('inbox-item', new Date(item.at).getTime() > seen && 'unread')}
                    onClick={() => { closeInbox(); router.push(item.href); }}
                  >
                    <div className="inbox-item-top">
                      <Pill tone={item.tone} dot>{L(item.labelTh, item.labelEn)}</Pill>
                      <span className="upd-time">{timeAgo(item.at, lang)}</span>
                    </div>
                    <div className="inbox-item-row">
                      <div>
                        <div className="upd-brand">{item.brand}</div>
                        <div className="inbox-item-title" style={{ fontWeight: 500 }}>{L(item.textTh, item.textEn)}</div>
                      </div>
                      <span className="inbox-arrow">→</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Modal>
      </div>
    </div>
  );
}
