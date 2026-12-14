'use client';

import { useState } from 'react';
import { postApi } from '@/lib/api-client';
import { useL } from '@/lib/language-context';
import { useInvalidatePortal } from '@/lib/portal/queries';
import { SparkIcon } from './icons';
import { cx, useToast } from './ui';

/** "Scan AI Insights": generates the Audience Snapshot and refreshes the readiness score. */
export function AiScanButton({ className, label, small }: { className?: string; label?: string; small?: boolean }) {
  const L = useL();
  const toast = useToast();
  const invalidate = useInvalidatePortal();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await postApi('/api/portal/ai-insights', {});
      await Promise.all([invalidate('ai-insight'), invalidate('media-kit'), invalidate('leaderboard')]);
      toast(L('อัปเดต AI Insights แล้ว', 'AI Insights updated'));
    } catch (error) {
      toast(error instanceof Error ? error.message : L('สแกนไม่สำเร็จ', 'Scan failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={cx('btn', small ? 'btn-soft btn-sm' : 'btn-brand', className)} disabled={busy} onClick={() => void run()}>
      <SparkIcon /> {busy ? L('กำลังสแกน…', 'Scanning…') : label ?? L('สแกน AI Insights', 'Scan AI Insights')}
    </button>
  );
}
