import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { SLUG_PATTERN, loadMediaKit, slugFromHandle } from '@/lib/portal/media-kit';

// The signed-in creator's media kit (GET) and its public-link settings (POST
// { public, slug }). The public page is /m/<slug>, shown only when public.

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient: db, user } = caller.value;

  const [{ data: settings }, kit] = await Promise.all([
    db.from('creator_profiles').select('media_kit_public, media_kit_slug, social_handle').eq('user_id', user.id).maybeSingle(),
    loadMediaKit(db, user.id),
  ]);
  return NextResponse.json({
    settings: {
      public: Boolean(settings?.media_kit_public),
      slug: (settings?.media_kit_slug as string | null) ?? slugFromHandle(settings?.social_handle as string | null, user.id),
      saved: Boolean(settings?.media_kit_slug),
    },
    kit,
  });
}

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient: db, user, role } = caller.value;
  if (role !== 'creator') return NextResponse.json({ error: 'Only creators have a media kit.' }, { status: 403 });

  const body = await request.json().catch(() => ({})) as { public?: unknown; slug?: unknown };
  const slug = String(body.slug ?? '').trim().toLowerCase();
  if (!SLUG_PATTERN.test(slug)) {
    return NextResponse.json({ error: 'Use 3–40 letters, numbers, dots, dashes or underscores for your link.' }, { status: 400 });
  }
  const { data: taken } = await db.from('creator_profiles').select('user_id').eq('media_kit_slug', slug).neq('user_id', user.id).limit(1);
  if (taken && taken.length > 0) return NextResponse.json({ error: 'That link is already taken. Try another.' }, { status: 409 });

  const { error } = await db
    .from('creator_profiles')
    .update({ media_kit_public: Boolean(body.public), media_kit_slug: slug })
    .eq('user_id', user.id);
  if (error) {
    console.error('MEDIA KIT SAVE FAILED', error);
    const conflict = error.code === '23505';
    return NextResponse.json({ error: conflict ? 'That link is already taken. Try another.' : 'Could not save your media kit settings.' }, { status: conflict ? 409 : 500 });
  }
  return NextResponse.json({ ok: true, public: Boolean(body.public), slug });
}
