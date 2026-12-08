'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GraduationCap, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase-client';
import { useUiStore } from '@/lib/ui-store';
import { useT } from '@/lib/language-context';

// Until 2026-12-05 sign-up pre-filled "Assumption University", so KKU (and
// other) creators who did not change it were listed under AU. Profiles last
// saved before that fix are asked to confirm once.
const UNIVERSITY_DEFAULT_REMOVED_AT = '2026-12-05T15:13:00Z';
const OLD_DEFAULT_UNIVERSITY = 'Assumption University';
const LINE_PROMPT_DISMISSED_KEY = 'rk-line-prompt-dismissed-at';
const LINE_PROMPT_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** Prompts shown on the creator dashboard: confirm university, connect LINE. */
export function CreatorPrompts() {
  const t = useT();
  const { creatorProfile, sessionUser, confirmCreatorUniversity } = useUiStore();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [lineLinked, setLineLinked] = useState<boolean | null>(null);
  const [lineSnoozed, setLineSnoozed] = useState(true);

  const userId = sessionUser?.id;
  useEffect(() => {
    if (!supabase || !userId) return;
    let mounted = true;
    void supabase
      .from('creator_profiles')
      .select('line_user_id')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (mounted) setLineLinked(Boolean(data?.line_user_id));
      });
    const dismissedAt = Number(window.localStorage.getItem(LINE_PROMPT_DISMISSED_KEY) ?? 0);
    setLineSnoozed(Date.now() - dismissedAt < LINE_PROMPT_SNOOZE_MS);
    return () => {
      mounted = false;
    };
  }, [userId]);

  if (!creatorProfile || !userId) return null;

  const needsUniversityCheck = creatorProfile.university === OLD_DEFAULT_UNIVERSITY
    && (!creatorProfile.updatedAt || creatorProfile.updatedAt < UNIVERSITY_DEFAULT_REMOVED_AT);
  const showLinePrompt = lineLinked === false && !lineSnoozed;
  if (!needsUniversityCheck && !showLinePrompt) return null;

  const confirm = async () => {
    setError('');
    setConfirming(true);
    try {
      await confirmCreatorUniversity();
    } catch (confirmError) {
      setError(confirmError instanceof Error ? confirmError.message : 'Could not save.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      {needsUniversityCheck && (
        <div className="panel flex flex-col gap-3 border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <GraduationCap className="mt-0.5 size-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold">{t.promptUniversityTitle(OLD_DEFAULT_UNIVERSITY)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t.promptUniversitySub}</p>
              {error && <p className="mt-1 text-xs font-medium text-red-700">{error}</p>}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button asChild variant="outline" size="sm" className="border-border bg-white">
              <Link href="/account">{t.promptUniversityChange}</Link>
            </Button>
            <Button size="sm" className="bg-primary text-white" disabled={confirming} onClick={() => void confirm()}>
              {t.promptUniversityYes}
            </Button>
          </div>
        </div>
      )}
      {showLinePrompt && (
        <div className="panel flex flex-col gap-3 border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <MessageCircle className="mt-0.5 size-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-semibold">{t.promptLineTitle}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t.promptLineSub}</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-border bg-white"
              onClick={() => {
                window.localStorage.setItem(LINE_PROMPT_DISMISSED_KEY, String(Date.now()));
                setLineSnoozed(true);
              }}
            >
              {t.promptDismiss}
            </Button>
            <Button asChild size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
              <Link href={`/creators/${userId}#line`}>{t.promptLineAction}</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
