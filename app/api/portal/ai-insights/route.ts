import { NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/server-auth';
import { decryptToken } from '@/lib/social/crypto';
import { instagramAudience, type InstagramAudience } from '@/lib/social/instagram';

// AI Audience Snapshot for the signed-in creator.
//   GET  → the saved snapshot (or null)
//   POST → generate a new one with OpenAI from the creator's profile, their
//          approved posts and (when Instagram allows it) their follower
//          demographics. Limited to once every 6 hours.

const openAiApiKey = process.env.OPENAI_API_KEY;
const openAiModel = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
const COOLDOWN_MS = 6 * 60 * 60 * 1000;
const COLUMNS = 'persona_title, persona_text, locations_title, locations_text, keywords, strengths, audience_source, generated_at';

type Insight = {
  persona_title: string;
  persona_text: string;
  locations_title: string;
  locations_text: string;
  keywords: string[];
  strengths: string[];
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['persona_title', 'persona_text', 'locations_title', 'locations_text', 'keywords', 'strengths'],
  properties: {
    persona_title: { type: 'string', description: 'Short audience persona headline, max 6 words, e.g. "Gen Z Beauty & Cafe Students".' },
    persona_text: { type: 'string', description: 'One or two sentences on who the audience is and why brands should care. Max 220 characters.' },
    locations_title: { type: 'string', description: 'Top locations headline, e.g. "Bangkok 44% • Khon Kaen 28%". Only use percentages that appear in the data.' },
    locations_text: { type: 'string', description: 'One sentence about reach and where the audience is. Max 180 characters.' },
    keywords: { type: 'array', items: { type: 'string' }, description: '3 to 5 high-intent hashtags/keywords for this audience, each starting with #. Thai is fine.' },
    strengths: { type: 'array', items: { type: 'string' }, description: '2 or 3 short selling points (max 8 words each) brands use to book this creator.' },
  },
} as const;

export async function GET(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient, user } = caller.value;
  const { data } = await adminClient.from('creator_ai_insights').select(COLUMNS).eq('creator_id', user.id).maybeSingle();
  return NextResponse.json({ insight: data ?? null, configured: Boolean(openAiApiKey) });
}

export async function POST(request: Request) {
  const caller = await getRequestUser(request);
  if (!caller.ok) return NextResponse.json({ error: caller.error }, { status: caller.status });
  const { adminClient: db, user, role } = caller.value;
  if (role !== 'creator') return NextResponse.json({ error: 'Only creators can scan AI insights.' }, { status: 403 });
  if (!openAiApiKey) return NextResponse.json({ error: 'AI Insights is not set up yet (OPENAI_API_KEY is missing).' }, { status: 503 });

  const { data: existing } = await db.from('creator_ai_insights').select('generated_at').eq('creator_id', user.id).maybeSingle();
  if (existing?.generated_at) {
    const wait = new Date(existing.generated_at as string).getTime() + COOLDOWN_MS - Date.now();
    if (wait > 0) {
      const hours = Math.ceil(wait / (60 * 60 * 1000));
      return NextResponse.json({ error: `You can scan again in about ${hours} hour${hours === 1 ? '' : 's'}.` }, { status: 429 });
    }
  }

  const [{ data: profile }, { data: submissions }, { data: instagram }] = await Promise.all([
    db.from('creator_profiles')
      .select('creator_name, bio, content_categories, content_types, creative_focus, university, faculty, province, country, language, platform, follower_count, engagement_rate, additional_platforms')
      .eq('user_id', user.id)
      .maybeSingle(),
    db.from('submissions')
      .select('campaign_id, platform, content_type, note, views, likes, comments, shares, saves, engagement_rate, status')
      .eq('creator_ref', user.id)
      .order('submitted_at', { ascending: false })
      .limit(30),
    db.from('social_connections').select('external_user_id, access_token_enc').eq('creator_id', user.id).eq('platform', 'instagram').maybeSingle(),
  ]);
  if (!profile) return NextResponse.json({ error: 'Finish your profile first.' }, { status: 400 });

  const campaignIds = [...new Set((submissions ?? []).map(row => row.campaign_id as string))];
  const { data: campaigns } = campaignIds.length
    ? await db.from('campaigns').select('id, name, client_name').in('id', campaignIds)
    : { data: [] as { id: string; name: string; client_name: string }[] };
  const campaignById = new Map((campaigns ?? []).map(row => [row.id as string, `${row.client_name}: ${row.name}`]));

  let audience: InstagramAudience | null = null;
  if (instagram?.access_token_enc && instagram.external_user_id) {
    try {
      audience = await instagramAudience(decryptToken(instagram.access_token_enc as string), instagram.external_user_id as string);
    } catch (error) {
      console.error('INSTAGRAM AUDIENCE FAILED', error);
    }
  }

  const facts = {
    profile: {
      bio: profile.bio,
      categories: profile.content_categories,
      contentTypes: profile.content_types,
      creativeFocus: profile.creative_focus,
      university: profile.university,
      faculty: profile.faculty,
      province: profile.province,
      country: profile.country,
      language: profile.language,
      mainPlatform: profile.platform,
      followers: profile.follower_count,
      engagementRate: profile.engagement_rate,
      otherPlatforms: profile.additional_platforms,
    },
    posts: (submissions ?? []).map(row => ({
      campaign: campaignById.get(row.campaign_id as string) ?? null,
      platform: row.platform,
      type: row.content_type,
      note: typeof row.note === 'string' ? row.note.slice(0, 200) : null,
      views: row.views,
      likes: row.likes,
      comments: row.comments,
      shares: row.shares,
      saves: row.saves,
      engagementRate: row.engagement_rate,
      status: row.status,
    })),
    instagramAudience: audience,
  };

  let insight: Insight;
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openAiApiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model: openAiModel,
        input: [
          {
            role: 'system',
            content: [
              'You write the "Audience Snapshot" on a Thai student creator\'s media kit, read by brands deciding whether to book them.',
              'Use ONLY the facts given. Never invent numbers: percentages may come only from instagramAudience.',
              'If there is no instagramAudience, describe likely locations from the profile (university, province) without percentages, and say it is based on the profile.',
              'Be specific and concrete, no hype words. English text; hashtags may be Thai.',
            ].join(' '),
          },
          { role: 'user', content: JSON.stringify(facts) },
        ],
        text: { format: { type: 'json_schema', name: 'audience_snapshot', strict: true, schema: SCHEMA } },
      }),
    });
    if (!response.ok) throw new Error(`OpenAI ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const payload = await response.json() as { output_text?: string; output?: { content?: { text?: string }[] }[] };
    const text = payload.output_text ?? payload.output?.flatMap(item => item.content ?? []).map(item => item.text).filter(Boolean).join('\n') ?? '';
    insight = JSON.parse(text) as Insight;
  } catch (error) {
    console.error('AI INSIGHTS FAILED', error);
    return NextResponse.json({ error: 'The AI scan did not finish. Please try again in a minute.' }, { status: 502 });
  }

  const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  const row = {
    creator_id: user.id,
    persona_title: clean(insight.persona_title, 80),
    persona_text: clean(insight.persona_text, 300),
    locations_title: clean(insight.locations_title, 80),
    locations_text: clean(insight.locations_text, 260),
    keywords: (insight.keywords ?? []).map(item => clean(item, 40)).filter(Boolean).slice(0, 5),
    strengths: (insight.strengths ?? []).map(item => clean(item, 80)).filter(Boolean).slice(0, 3),
    audience_source: audience ? 'instagram' : 'profile',
    model: openAiModel,
    generated_at: new Date().toISOString(),
  };
  const { data: saved, error } = await db.from('creator_ai_insights').upsert(row, { onConflict: 'creator_id' }).select(COLUMNS).single();
  if (error) {
    console.error('AI INSIGHTS SAVE FAILED', error);
    return NextResponse.json({ error: 'Could not save the AI insights.' }, { status: 500 });
  }
  return NextResponse.json({ insight: saved });
}
