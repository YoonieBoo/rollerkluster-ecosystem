'use client';

import Link from 'next/link';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal } from '@/lib/portal/use-portal';
import { buildNotifications, CreatorShell } from '../shell';
import { Pill, timeAgo } from '../ui';

export function CreatorNotifications() {
  const L = useL();
  const { lang } = useLanguage();
  const portal = usePortal();
  const items = buildNotifications(portal);
  return (
    <CreatorShell page="notifications">
      <div className="card" style={{ maxWidth: 760 }}>
        <div className="inbox-list">
          {items.length === 0 && <div className="cal-mob-empty" style={{ display: 'block' }}>{L('ยังไม่มีการแจ้งเตือน', 'No notifications yet')}</div>}
          {items.map(item => (
            <Link key={item.id} href={item.href} className="inbox-item">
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
            </Link>
          ))}
        </div>
      </div>
    </CreatorShell>
  );
}
