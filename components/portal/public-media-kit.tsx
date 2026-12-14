'use client';

import { useLanguage, useL } from '@/lib/language-context';
import type { MediaKit } from '@/lib/portal/media-kit';
import { MediaKitBody, MediaKitSummary } from './media-kit-view';
import { cx } from './ui';

export function PublicMediaKit({ kit }: { kit: MediaKit }) {
  const L = useL();
  const { lang, setLang } = useLanguage();
  return (
    <div className="cp">
      <header className="topbar" style={{ position: 'sticky' }}>
        <div className="brand-mark">
          <div className="brand-logo">RK</div>
          <div className="brand-text">
            <div className="brand-name">RollerKluster</div>
            <div className="brand-sub">{L('มีเดียคิทครีเอเตอร์', 'Creator Media Kit')}</div>
          </div>
        </div>
        <div className="lang-pill">
          <button type="button" className={cx('lang-btn', lang === 'th' && 'active')} onClick={() => setLang('th')}>TH</button>
          <button type="button" className={cx('lang-btn', lang === 'en' && 'active')} onClick={() => setLang('en')}>EN</button>
        </div>
      </header>
      <main className="page-body">
        <div className="prof-grid">
          <div className="prof-left"><MediaKitSummary kit={kit} /></div>
          <MediaKitBody kit={kit} />
        </div>
        <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--cp-muted)', marginTop: 28 }}>
          {L('ต้องการร่วมงานกับครีเอเตอร์คนนี้? ติดต่อทีม RollerKluster', 'Want to work with this creator? Contact the RollerKluster team.')}
        </p>
      </main>
    </div>
  );
}
