'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getApi, postApi } from '@/lib/api-client';
import { formatBaht } from '@/lib/language-context';
import { cn } from '@/lib/utils';

// RollerKluster staff: creator withdrawal requests. Staff send the PromptPay
// transfer from the company bank account by hand, then mark the request paid
// here with the bank reference. The app never moves money itself.

type Withdrawal = {
  id: string;
  creator_name: string;
  amount: number;
  withholding_tax: number;
  net_amount: number;
  promptpay_id: string;
  account_name: string;
  status: 'requested' | 'paid' | 'rejected';
  note: string | null;
  transfer_reference: string | null;
  requested_at: string;
  processed_at: string | null;
};

const statusStyle: Record<Withdrawal['status'], string> = {
  requested: 'border-amber-200 bg-amber-50 text-amber-800',
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  rejected: 'border-red-200 bg-red-50 text-red-700',
};

export function PayoutsPanel() {
  const [rows, setRows] = useState<Withdrawal[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await getApi<{ withdrawals: Withdrawal[] }>('/api/portal/withdrawals/admin');
      setRows(result.withdrawals);
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load withdrawal requests.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, action: 'paid' | 'rejected') => {
    setBusy(true);
    setError('');
    try {
      await postApi('/api/portal/withdrawals/admin', { id, action, reference, note });
      setOpenId(null);
      setReference('');
      setNote('');
      await load();
    } catch (actError) {
      setError(actError instanceof Error ? actError.message : 'Could not update the request.');
    } finally {
      setBusy(false);
    }
  };

  const pending = (rows ?? []).filter(row => row.status === 'requested');
  const done = (rows ?? []).filter(row => row.status !== 'requested');

  const renderRow = (row: Withdrawal) => (
    <div key={row.id} className="px-5 py-4">
      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{row.creator_name}</p>
            <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-semibold', statusStyle[row.status])}>{row.status}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Requested {new Date(row.requested_at).toLocaleString()} · PromptPay <span className="font-mono">{row.promptpay_id}</span> · {row.account_name}
          </p>
          {row.transfer_reference && <p className="mt-1 text-xs text-muted-foreground">Ref {row.transfer_reference}</p>}
          {row.note && <p className="mt-1 text-xs text-muted-foreground">{row.note}</p>}
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold">Send {formatBaht(row.net_amount)}</p>
          <p className="text-xs text-muted-foreground">{formatBaht(row.amount)} − 3% tax {formatBaht(row.withholding_tax)}</p>
          {row.status === 'requested' && openId !== row.id && (
            <Button size="sm" variant="outline" className="mt-2 h-8 border-border bg-white text-xs" onClick={() => { setOpenId(row.id); setReference(''); setNote(''); }}>
              Process
            </Button>
          )}
        </div>
      </div>
      {openId === row.id && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">
            Transfer {formatBaht(row.net_amount)} to PromptPay {row.promptpay_id} ({row.account_name}) from the company account first, then enter the bank reference.
          </p>
          <Input value={reference} onChange={event => setReference(event.target.value)} placeholder="Bank transfer reference" className="h-9 bg-white" />
          <Input value={note} onChange={event => setNote(event.target.value)} placeholder="Note (required to reject)" className="h-9 bg-white" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="bg-primary text-white" disabled={busy || !reference.trim()} onClick={() => void act(row.id, 'paid')}>Mark paid</Button>
            <Button size="sm" variant="outline" className="border-border bg-white" disabled={busy || !note.trim()} onClick={() => void act(row.id, 'rejected')}>Reject</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpenId(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">Waiting to be paid ({pending.length})</h2>
          <p className="text-xs text-muted-foreground">Creators asked to withdraw their earnings to PromptPay.</p>
        </div>
        <div className="divide-y divide-border">
          {rows === null && !error && <p className="px-5 py-6 text-sm text-muted-foreground">Loading…</p>}
          {rows !== null && pending.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No requests waiting.</p>}
          {pending.map(renderRow)}
        </div>
      </div>
      {done.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="border-b border-border px-5 py-4"><h2 className="text-base font-semibold">Processed</h2></div>
          <div className="divide-y divide-border">{done.map(renderRow)}</div>
        </div>
      )}
    </div>
  );
}
