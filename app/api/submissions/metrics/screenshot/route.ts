import { NextResponse } from 'next/server';
import { canManageCampaign, getRequestUser } from '@/lib/server-auth';
import { isScreenshotReaderConfigured, readInsightsScreenshot } from '@/lib/insights-screenshot';

// Reads a post's numbers from a screenshot of its Insights (Instagram,
// TikTok…) so the creator doesn't have to type them. Nothing is saved here:
// the numbers fill the "Add numbers" form, the creator checks them and
// presses Save (→ /api/submissions/metrics, labelled self-reported).

const MAX_IMAGE_CHARS = 4_000_000; // ~3 MB image as a data URL (the page shrinks it first)

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;
  if (!isScreenshotReaderConfigured()) return NextResponse.json({ error: 'Reading screenshots is not set up yet.' }, { status: 503 });

  const body = await request.json().catch(() => ({})) as { submissionId?: unknown; image?: unknown };
  const submissionId = typeof body.submissionId === 'string' ? body.submissionId : '';
  const image = typeof body.image === 'string' ? body.image : '';
  if (!submissionId) return NextResponse.json({ error: 'submissionId is required.' }, { status: 400 });
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(image)) return NextResponse.json({ error: 'Please choose a PNG or JPG screenshot.' }, { status: 400 });
  if (image.length > MAX_IMAGE_CHARS) return NextResponse.json({ error: 'That image is too large.' }, { status: 413 });

  // Same people who may type the numbers in: the creator, or the campaign's reviewers.
  const { data: submission } = await adminClient
    .from('submissions')
    .select('id, campaign_id, creator_ref')
    .eq('id', submissionId)
    .maybeSingle();
  if (!submission) return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });
  if (submission.creator_ref !== user.id) {
    const { data: campaign } = await adminClient.from('campaigns').select('brand_owner_id').eq('id', submission.campaign_id).maybeSingle();
    if (!campaign || !canManageCampaign(caller.value, campaign.brand_owner_id)) {
      return NextResponse.json({ error: 'You cannot edit this submission.' }, { status: 403 });
    }
  }

  let metrics;
  try {
    metrics = await readInsightsScreenshot(image);
  } catch (error) {
    console.error('SCREENSHOT READ FAILED', error);
    return NextResponse.json({ error: 'Could not read the screenshot. Please try again, or type the numbers in.' }, { status: 502 });
  }
  if (!metrics) {
    return NextResponse.json({ error: 'No post numbers found. Use a screenshot of the post\'s Insights screen.' }, { status: 422 });
  }
  return NextResponse.json({ metrics });
}
