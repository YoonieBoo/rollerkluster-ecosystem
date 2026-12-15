'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckIcon, CloseIcon } from './icons';
import { RankBadge } from '@/components/rank-badge';

export function cx(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(' ');
}

export type Tone = 'gray' | 'brand' | 'green' | 'amber' | 'red' | 'blue';

export function Pill({ tone = 'gray', dot = false, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx('pill', `pill-${tone}`, className)}>
      {dot && <span className="pill-dot" />}
      {children}
    </span>
  );
}

/** Tier badge from the original design: shield icon + colour per tier family. */
export function TierPill({ tier, className }: { tier: string; className?: string }) {
  return <RankBadge rank={tier} className={cx('cp-tier', className)} />;
}

export function Trend({ value, tone }: { value: string; tone: 'up' | 'down' | 'flat' }) {
  return <span className={cx('trend-pill', `trend-${tone}`)}>{value}</span>;
}

export function KpiCard({ label, value, icon, trend, sub, onClick }: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  trend?: { value: string; tone: 'up' | 'down' | 'flat' } | null;
  sub?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <div
      className={cx('kpi-v2-card', onClick && 'clickable')}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? event => { if (event.key === 'Enter') onClick(); } : undefined}
    >
      <div className="kpi-v2-top">
        <span className="kpi-v2-label">{label}</span>
        {icon && <span className="kpi-v2-icon">{icon}</span>}
      </div>
      <div className="kpi-v2-mid">
        <span className="kpi-v2-val num">{value}</span>
        {trend && <Trend {...trend} />}
      </div>
    </div>
  );
}

export function SectionHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="section-head">
      <div>
        <div className="section-title">{title}</div>
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="cal-mob-empty" style={{ display: 'block' }}>{children}</div>;
}

/** The 4-step milestone dots (1 accepted, 2 content, 3 review, 4 done). */
export function Stepper({ step, done }: { step: number; done: boolean }) {
  return (
    <div className="ms-track">
      {[1, 2, 3, 4].map(n => {
        const isDone = done || step > n;
        const isActive = !done && step === n;
        return (
          <div key={n} className={cx('ms-node', isDone && 'done', isActive && 'active')}>
            <span className="ms-dot">{isDone ? <CheckIcon size={12} /> : n}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={cx('switch', on && 'on')}
      onClick={() => onChange(!on)}
      style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
    />
  );
}

export function Modal({ open, title, onClose, wide, children }: { open: boolean; title: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop open" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={cx('modal-box', wide && 'wide')} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: { background: 'var(--red-soft)', color: 'var(--red)', borderColor: '#fecaca' },
    success: { background: 'var(--green-soft)', color: 'var(--green-dark)', borderColor: '#bbf7d0' },
    info: { background: 'var(--brand-soft)', color: 'var(--brand)', borderColor: 'var(--brand-border)' },
  }[tone];
  return (
    <div style={{ ...styles, border: '1px solid', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
      {children}
    </div>
  );
}

const ToastContext = createContext<(text: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((next: string) => {
    setText(next);
    setShown(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(false), 2600);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="cp" style={{ minHeight: 0, background: 'transparent' }}>
        <div className={cx('toast', shown && 'show')} role="status" aria-live="polite">{text}</div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export function initialsOf(name: string) {
  // Words only (letters/digits, any script), so 'Abac / AU' gives 'AA', not 'A/'.
  const parts = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function compactNumber(value: number | null | undefined) {
  const n = value ?? 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-US');
}

export function baht(amount: number) {
  return `฿${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatDay(value: string | Date | undefined | null, lang: 'th' | 'en') {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value.length === 10 ? `${value}T00:00:00` : value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeAgo(value: string | undefined | null, lang: 'th' | 'en') {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return '';
  const minutes = Math.max(0, Math.round(diff / 60000));
  const th = lang === 'th';
  if (minutes < 1) return th ? 'เมื่อสักครู่' : 'Just now';
  if (minutes < 60) return th ? `${minutes} นาทีที่แล้ว` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return th ? `${hours} ชม. ที่แล้ว` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return th ? 'เมื่อวาน' : 'Yesterday';
  if (days < 30) return th ? `${days} วันที่แล้ว` : `${days}d ago`;
  return formatDay(value, lang);
}
