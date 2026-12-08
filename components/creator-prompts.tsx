'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase-client';
import { useUiStore } from '@/lib/ui-store';
import { useT } from '@/lib/language-context';

const LINE_PROMPT_DISMISSED_KEY = 'rk-line-prompt-dismissed-at';
const LINE_PROMPT_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** Prompt shown on the creator dashboard: connect LINE. */
export function CreatorPrompts() {
  const t = useT();
  const { creatorProfile, sessionUser } = useUiStore();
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

  if (lineLinked !== false || lineSnoozed) return null;

  return (
    <div className="mb-6">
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
    </div>
  );
}
