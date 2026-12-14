import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadMediaKit, serviceClient, SLUG_PATTERN } from '@/lib/portal/media-kit';
import { PublicMediaKit } from '@/components/portal/public-media-kit';

// Public creator media kit, shared with brands as a link. Shown only when
// the creator turned it on (creator_profiles.media_kit_public).

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  const value = slug.toLowerCase();
  if (!SLUG_PATTERN.test(value)) return null;
  const db = serviceClient();
  if (!db) return null;
  const { data: profile } = await db
    .from('creator_profiles')
    .select('user_id, media_kit_public')
    .eq('media_kit_slug', value)
    .maybeSingle();
  if (!profile?.media_kit_public) return null;
  return loadMediaKit(db, profile.user_id as string);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const kit = await load((await params).slug);
  if (!kit) return { title: 'Media kit | RollerKluster', robots: { index: false } };
  return {
    title: `${kit.name} — Media Kit | RollerKluster`,
    description: kit.bio.slice(0, 160) || `${kit.name} on RollerKluster`,
    robots: { index: false },
  };
}

export default async function MediaKitPage({ params }: { params: Promise<{ slug: string }> }) {
  const kit = await load((await params).slug);
  if (!kit) notFound();
  return <PublicMediaKit kit={kit} />;
}
