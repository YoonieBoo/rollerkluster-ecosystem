import type { SupabaseClient } from '@supabase/supabase-js';

// Server-only. A creator's balance, from engagement fees and withdrawals.
//   earned    = fees of completed engagements
//   pending   = fees of accepted / active engagements (work not finished yet)
//   withdrawn = withdrawals requested or paid (rejected ones are given back)
//   available = earned - withdrawn

export const WITHHOLDING_TAX_RATE = 0.03;
export const MIN_WITHDRAWAL = 100;

export type WithdrawalRow = {
  id: string;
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

export type Balance = { earned: number; pending: number; withdrawn: number; available: number; openRequest: boolean };

const money = (value: unknown) => {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export function splitTax(amount: number) {
  const withholdingTax = Math.round(amount * WITHHOLDING_TAX_RATE * 100) / 100;
  return { withholdingTax, net: Math.round((amount - withholdingTax) * 100) / 100 };
}

export async function loadBalance(db: SupabaseClient, creatorId: string): Promise<{ balance: Balance; withdrawals: WithdrawalRow[] }> {
  const [engagements, withdrawals] = await Promise.all([
    db.from('engagements').select('status, fee').eq('creator_id', creatorId),
    db.from('withdrawals')
      .select('id, amount, withholding_tax, net_amount, promptpay_id, account_name, status, note, transfer_reference, requested_at, processed_at')
      .eq('creator_id', creatorId)
      .order('requested_at', { ascending: false }),
  ]);
  if (engagements.error) throw engagements.error;
  if (withdrawals.error) throw withdrawals.error;

  let earned = 0;
  let pending = 0;
  for (const row of engagements.data ?? []) {
    if (row.status === 'completed') earned += money(row.fee);
    else if (row.status === 'accepted' || row.status === 'active') pending += money(row.fee);
  }
  const rows = ((withdrawals.data ?? []) as WithdrawalRow[]).map(row => ({
    ...row,
    amount: money(row.amount),
    withholding_tax: money(row.withholding_tax),
    net_amount: money(row.net_amount),
  }));
  const withdrawn = rows.filter(row => row.status !== 'rejected').reduce((sum, row) => sum + row.amount, 0);
  return {
    balance: {
      earned,
      pending,
      withdrawn,
      available: Math.max(0, Math.round((earned - withdrawn) * 100) / 100),
      openRequest: rows.some(row => row.status === 'requested'),
    },
    withdrawals: rows,
  };
}

/** Thai PromptPay: a 10-digit mobile number or a 13-digit national ID. */
export function normalizePromptPay(value: string) {
  const digits = value.replace(/[\s-]/g, '');
  if (/^0\d{9}$/.test(digits) || /^\d{13}$/.test(digits)) return digits;
  return null;
}

export function maskPromptPay(value: string) {
  return value.length <= 4 ? value : `${'•'.repeat(value.length - 4)}${value.slice(-4)}`;
}
