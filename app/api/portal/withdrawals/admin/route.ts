import { NextResponse } from 'next/server';
import { getRequestUser, type RequestUser } from '@/lib/server-auth';
import { notifyCreator } from '@/lib/notify-creator';

// RollerKluster staff (campaign managers and admins): list withdrawal
// requests (GET) and mark one paid or rejected after sending the PromptPay
// transfer by hand (POST). The app never moves money itself.

const canProcessPayouts = (caller: RequestUser) => caller.role === 'admin' || caller.campaignManagerType !== null;

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  if (!canProcessPayouts(caller.value)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const db = caller.value.adminClient;

  const { data, error } = await db
    .from('withdrawals')
    .select('id, creator_id, amount, withholding_tax, net_amount, promptpay_id, account_name, status, note, transfer_reference, requested_at, processed_at')
    .order('requested_at', { ascending: false })
    .limit(200);
  if (error) {
    console.error('PAYOUTS LOAD FAILED', error);
    return NextResponse.json({ error: 'Could not load withdrawal requests.' }, { status: 500 });
  }
  const creatorIds = [...new Set((data ?? []).map(row => row.creator_id as string))];
  const { data: profiles } = creatorIds.length
    ? await db.from('creator_profiles').select('user_id, creator_name, social_handle').in('user_id', creatorIds)
    : { data: [] as { user_id: string; creator_name: string | null; social_handle: string | null }[] };
  const nameById = new Map((profiles ?? []).map(row => [row.user_id as string, (row.creator_name || row.social_handle || 'Creator') as string]));
  return NextResponse.json({
    withdrawals: (data ?? []).map(row => ({ ...row, creator_name: nameById.get(row.creator_id as string) ?? 'Creator' })),
  });
}

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  if (!canProcessPayouts(caller.value)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const { adminClient: db, user } = caller.value;

  const body = await request.json().catch(() => ({})) as { id?: unknown; action?: unknown; reference?: unknown; note?: unknown };
  const id = String(body.id ?? '');
  const action = body.action === 'paid' || body.action === 'rejected' ? body.action : null;
  const reference = String(body.reference ?? '').trim().slice(0, 120);
  const note = String(body.note ?? '').trim().slice(0, 500);
  if (!id || !action) return NextResponse.json({ error: 'Choose a request and an action.' }, { status: 400 });
  if (action === 'paid' && !reference) return NextResponse.json({ error: 'Enter the transfer reference from the bank slip.' }, { status: 400 });
  if (action === 'rejected' && !note) return NextResponse.json({ error: 'Tell the creator why it was rejected.' }, { status: 400 });

  const { data: updated, error } = await db
    .from('withdrawals')
    .update({
      status: action,
      transfer_reference: action === 'paid' ? reference : null,
      note: note || null,
      processed_at: new Date().toISOString(),
      processed_by: user.id,
    })
    .eq('id', id)
    .eq('status', 'requested')
    .select('creator_id, net_amount')
    .maybeSingle();
  if (error) {
    console.error('PAYOUT UPDATE FAILED', error);
    return NextResponse.json({ error: 'Could not update the request.' }, { status: 500 });
  }
  if (!updated) return NextResponse.json({ error: 'This request was already processed.' }, { status: 409 });

  await notifyCreator(db, updated.creator_id as string, action === 'paid'
    ? { title: 'Payout sent', body: `฿${Number(updated.net_amount).toLocaleString('en-US')} was sent to your PromptPay.`, url: '/revenue' }
    : { title: 'Withdrawal not processed', body: note, url: '/revenue' },
  ).catch(() => null);
  return NextResponse.json({ ok: true });
}
