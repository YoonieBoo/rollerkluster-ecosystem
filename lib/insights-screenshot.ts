// Server-only. Reads one post's numbers from a screenshot of its insights
// screen with OpenAI vision. Used by /api/submissions/metrics/screenshot.

const openAiApiKey = process.env.OPENAI_API_KEY;
const openAiModel = process.env.OPENAI_VISION_MODEL ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

const number = { type: ['integer', 'null'] };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_insights', 'views', 'reach', 'likes', 'comments', 'shares', 'saves'],
  properties: {
    is_insights: { type: 'boolean' },
    views: number,
    reach: number,
    likes: number,
    comments: number,
    shares: number,
    saves: number,
  },
};

export type Reading = { is_insights: boolean; views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null };


export type ScreenshotMetrics = { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null };

export const isScreenshotReaderConfigured = () => Boolean(openAiApiKey);

/** null = the image isn't a post's insights screen / no numbers on it. Throws on API failure. */
export async function readInsightsScreenshot(image: string): Promise<ScreenshotMetrics | null> {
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
            'You read the numbers from a screenshot of ONE social media post\'s insights / statistics screen (Instagram, TikTok, Facebook, YouTube; the app may be in Thai or English).',
            'Return each number as a whole integer: "1.2K" or "1.2 พัน" = 1200, "3.4M" or "3.4 ล้าน" = 3400000, "12,345" = 12345.',
            'views = Views / Plays / การดู / ยอดดู. reach = Accounts reached / Reach / บัญชีที่เข้าถึง. likes = Likes / ถูกใจ. comments = Comments / ความคิดเห็น. shares = Shares / แชร์. saves = Saves / บันทึก.',
            'Use null for anything not clearly shown. Never guess or calculate. Ignore follower counts and account-wide totals.',
            'is_insights = false if the image is not a post\'s statistics screen.',
          ].join(' '),
        },
        {
          role: 'user',
          content: [
            { type: 'input_text', text: 'Read the post\'s numbers from this screenshot.' },
            { type: 'input_image', image_url: image, detail: 'high' },
          ],
        },
      ],
      text: { format: { type: 'json_schema', name: 'post_insights', strict: true, schema: SCHEMA } },
    }),
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json() as { output_text?: string; output?: { content?: { text?: string }[] }[] };
  const text = payload.output_text ?? payload.output?.flatMap(item => item.content ?? []).map(item => item.text).filter(Boolean).join('\n') ?? '';
  const reading = JSON.parse(text) as Reading;
  const clean = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000_000 ? Math.round(value) : null);
  const metrics = {
    views: clean(reading.views) ?? clean(reading.reach),
    likes: clean(reading.likes),
    comments: clean(reading.comments),
    shares: clean(reading.shares),
    saves: clean(reading.saves),
  };
  if (!reading.is_insights || Object.values(metrics).every(value => value === null)) return null;
  return metrics;
}
