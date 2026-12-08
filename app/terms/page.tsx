import type { Metadata } from 'next';
import Link from 'next/link';

// Public Terms of Service (no login). TikTok requires a Terms URL on the
// developer app; Meta shows it next to the privacy policy.
// Organisation name and contact: confirm with the team before app review.

export const metadata: Metadata = { title: 'Terms of Service · RollerKluster' };

const CONTACT_EMAIL = 'creators@rollerkluster.com';
const UPDATED = '9 December 2026';

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-white">
      <div className="mx-auto max-w-3xl px-6 py-12 text-sm leading-7 text-foreground">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">RollerKluster</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Terms of Service</h1>
        <p className="mt-1 text-muted-foreground">Last updated: {UPDATED}</p>

        <Section title="1. The service">
          RollerKluster connects student creators with campaigns run by brands and campaign managers. Creators build a
          profile, receive invites or request to join campaigns, submit links to the content they publish, and see their
          results and fees. Brands and campaign managers create campaigns, invite creators and review content.
        </Section>

        <Section title="2. Your account">
          You must give accurate information, including your university and social accounts, and keep your password safe.
          You are responsible for what happens under your account. We may suspend accounts that give false information or
          break these terms.
        </Section>

        <Section title="3. Connecting Instagram or TikTok">
          Connecting is optional. When you connect, you allow RollerKluster to read your follower count and the performance
          numbers of posts you submit to campaigns, as described in the{' '}
          <Link className="font-semibold text-primary" href="/privacy">Privacy Policy</Link>. We never post for you. You can
          disconnect at any time from My profile. Your use of Instagram and TikTok is also governed by their own terms.
        </Section>

        <Section title="4. Your content">
          You keep ownership of the content you create. By submitting a link to a campaign, you allow the brand or campaign
          manager of that campaign to view it and its results for that campaign. Any further use (for example reposting)
          must be agreed in the campaign brief or separately with you.
        </Section>

        <Section title="5. Campaigns and fees">
          Each campaign&apos;s brief sets out what is expected. Fees shown in RollerKluster are those set by the brand or
          campaign manager for your participation and are paid by them under the arrangement for that campaign. Content must
          follow the brief, the law, and the platforms&apos; rules, including disclosing paid partnerships where required.
        </Section>

        <Section title="6. Acceptable use">
          Do not submit content that is not yours, misrepresent your audience or results, try to access other people&apos;s
          accounts or data, or interfere with the service.
        </Section>

        <Section title="7. Changes and availability">
          We may change or pause parts of the service and update these terms. We will show the date of the latest version on
          this page. The service is provided as is; we are not responsible for outages of Instagram, TikTok or LINE.
        </Section>

        <Section title="8. Contact">
          Questions: <a className="font-semibold text-primary" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 text-muted-foreground">{children}</div>
    </section>
  );
}
