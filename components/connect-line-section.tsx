'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/lib/supabase-client';
import { useT } from '@/lib/language-context';

// Lets a creator link their LINE account so notifications reach them there.

function generateLineLinkCode() {
  // Short, easy to type back into a LINE chat by hand.
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export function ConnectLineSection({ userId }: { userId: string }) {
  const t = useT();
  const [status, setStatus] = useState<'loading' | 'connected' | 'code' | 'none'>('loading');
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const addFriendUrl = process.env.NEXT_PUBLIC_LINE_OA_ADD_FRIEND_URL;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase) return;
      const { data } = await supabase
        .from('creator_profiles')
        .select('line_user_id, line_link_code')
        .eq('user_id', userId)
        .maybeSingle();
      if (cancelled) return;
      if (data?.line_user_id) {
        setStatus('connected');
      } else if (data?.line_link_code) {
        setLinkCode(data.line_link_code);
        setStatus('code');
      } else {
        setStatus('none');
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const generateCode = async () => {
    if (!supabase) return;
    setError('');
    setGenerating(true);
    try {
      const code = generateLineLinkCode();
      const { error: updateError } = await supabase
        .from('creator_profiles')
        .update({ line_link_code: code })
        .eq('user_id', userId);
      if (updateError) throw updateError;
      setLinkCode(code);
      setStatus('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a LINE code.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section id="line" className="panel scroll-mt-6 overflow-hidden">
      <div className="border-b border-border px-5 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="section-heading">{t.lineTitle}</h2>
          </div>
          {status === 'connected' && (
            <Badge className="shrink-0 rounded-full bg-primary/10 text-primary hover:bg-blue-50">{t.lineConnected}</Badge>
          )}
        </div>
      </div>
      <div className="p-5">
        {status === 'loading' && <p className="text-sm text-muted-foreground">{t.lineChecking}</p>}

        {status === 'none' && (
          <Button className="bg-primary text-white" disabled={generating} onClick={() => void generateCode()}>
            {generating ? t.lineGenerating : t.lineGetCode}
          </Button>
        )}

        {status === 'code' && linkCode && (
          <div className="space-y-3">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
              <li>
                {addFriendUrl ? (
                  <a href={addFriendUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                    {t.lineAddUs}
                  </a>
                ) : (
                  <span>{t.lineAddUsFallback}</span>
                )}
              </li>
              <li>{t.lineSendCode}</li>
            </ol>
            <p className="w-fit rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-lg font-bold tracking-widest text-primary">
              {linkCode}
            </p>
            <p className="text-xs text-muted-foreground">{t.lineAutoConnect}</p>
          </div>
        )}

        {status === 'connected' && (
          <p className="text-sm text-muted-foreground">{t.lineConnectedSub}</p>
        )}

        {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      </div>
    </section>
  );
}
