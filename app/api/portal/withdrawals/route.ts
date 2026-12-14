import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { MIN_WITHDRAWAL, loadBalance, maskPromptPay, normalizePromptPay, splitTax } from '@/lib/portal/earnings';

// The signed-in creator's balance and withdrawal requests (GET), and a new
// request (POST). A RollerKluster campaign manager pays it by hand.

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;
  try {
    const { balance, withdrawals } = await loadBalance(adminClient, user.id);
    return NextResponse.json({
      balance,
      withdrawals: withdrawals.map(row => ({ ...row, promptpay_id: maskPromptPay(row.promptpay_id) })),
    });
  } catch (error) {
    console.error('WITHDRAWALS LOAD FAILED', error);
    return NextResponse.json({ error: 'Could not load your earnings.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user, role } = caller.value;
  if (role !== 'creator') return NextResponse.json({ error: 'Only creators can withdraw.' }, { status: 403 });

  const body = await request.json().catch(() => ({})) as { amount?: unknown; promptpayId?: unknown; accountName?: unknown };
  const amount = Math.round(Number(body.amount) * 100) / 100;
  const promptpayId = normalizePromptPay(String(body.promptpayId ?? ''));
  const accountName = String(body.accountName ?? '').trim().slice(0, 120);

  if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL) {
    return NextResponse.json({ error: `The minimum withdrawal is ฿${MIN_WITHDRAWAL}.` }, { status: 400 });
  }
  if (!promptpayId) {
    return NextResponse.json({ error: 'Enter a PromptPay mobile number (10 digits) or national ID (13 digits).' }, { status: 400 });
  }
  if (accountName.length < 2) {
    return NextResponse.json({ error: 'Enter the account holder name.' }, { status: 400 });
  }

  try {
    const { balance } = await loadBalance(adminClient, user.id);
    if (balance.openRequest) {
      return NextResponse.json({ error: 'You already have a withdrawal being processed. Please wait until it is paid.' }, { status: 409 });
    }
    if (amount > balance.available) {
      return NextResponse.json({ error: `You can withdraw up to ฿${balance.available.toLocaleString('en-US')}.` }, { status: 400 });
    }
    const { withholdingTax, net } = splitTax(amount);
    const { data, error } = await adminClient.from('withdrawals').insert({
      creator_id: user.id,
      amount,
      withholding_tax: withholdingTax,
      net_amount: net,
      promptpay_id: promptpayId,
      account_name: accountName,
    }).select('id').single();
    if (error) throw error;
    return NextResponse.json({ id: data.id });
  } catch (error) {
    console.error('WITHDRAWAL REQUEST FAILED', error);
    return NextResponse.json({ error: 'Could not send your withdrawal request. Please try again.' }, { status: 500 });
  }
}
