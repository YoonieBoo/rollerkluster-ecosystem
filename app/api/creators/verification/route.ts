import { NextResponse } from 'next/server';
import { getRequestUser, isBrandOrAdmin } from '@/lib/server-auth';
import { notifyCreator } from '@/lib/notify-creator';

// Approve or reject a creator application. Runs with the service role
// because the database only lets a creator edit their own profile — the old
// in-browser update was silently ignored, so no creator was ever verified.

type VerificationRequest = {
  creatorId?: string;
  status?: 'verified' | 'rejected';
};

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, role, user } = caller.value;
  if (!isBrandOrAdmin(role)) {
    return NextResponse.json({ error: 'Only brand or admin users can review creator applications.' }, { status: 403 });
  }

  const body = await request.json() as VerificationRequest;
  const creatorId = body.creatorId?.trim();
  if (!creatorId || (body.status !== 'verified' && body.status !== 'rejected')) {
    return NextResponse.json({ error: 'creatorId and a status of verified or rejected are required.' }, { status: 400 });
  }

  const { data: updated, error } = await adminClient
    .from('creator_profiles')
    .update({
      verification_status: body.status,
      verified_by: user.id,
      verified_at: body.status === 'verified' ? new Date().toISOString() : null,
    })
    .eq('user_id', creatorId)
    .select('user_id');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated || updated.length === 0) {
    return NextResponse.json({ error: 'Creator profile not found.' }, { status: 404 });
  }

  const notified = await notifyCreator(adminClient, creatorId, body.status === 'verified'
    ? {
        title: 'Profile approved / โปรไฟล์ได้รับการอนุมัติ',
        body: 'Your creator profile is verified. You can now take part in campaigns. / โปรไฟล์ครีเอเตอร์ของคุณได้รับการยืนยันแล้ว',
        url: '/dashboard',
      }
    : {
        title: 'Profile not approved / โปรไฟล์ไม่ได้รับการอนุมัติ',
        body: 'Your creator application was not approved. Please check your profile details. / กรุณาตรวจสอบข้อมูลโปรไฟล์ของคุณ',
        url: '/account',
      });

  return NextResponse.json({ ok: true, notified });
}
