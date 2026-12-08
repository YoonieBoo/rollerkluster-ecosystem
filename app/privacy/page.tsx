import type { Metadata } from 'next';

// Public privacy policy (no login). Linked from the Meta and TikTok developer
// apps, which require one before they approve Instagram / TikTok access.
// Contact address and organisation name: confirm with the team before
// submitting the apps for review.

export const metadata: Metadata = { title: 'Privacy Policy · RollerKluster' };

const CONTACT_EMAIL = 'creators@rollerkluster.com';
const UPDATED = '9 December 2026';

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-white">
      <div className="mx-auto max-w-3xl px-6 py-12 text-sm leading-7 text-foreground">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">RollerKluster</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="mt-1 text-muted-foreground">Last updated: {UPDATED}</p>

        <Section title="Who we are">
          RollerKluster is a creator platform that connects student creators with campaigns run by brands and campaign
          managers. This policy explains what we collect, why, and how you can remove it.
        </Section>

        <Section title="What we collect">
          <ul className="list-disc space-y-1 pl-5">
            <li>Account details you give us: name, email, university, faculty, social handles, content categories and profile photo.</li>
            <li>Content you submit for campaigns: links to your posts and your notes.</li>
            <li>
              If you connect Instagram or TikTok: your account ID and username, follower count, and for posts you submitted
              to a campaign, their views, reach, likes, comments, shares and saves. We use the official Instagram and TikTok
              APIs only with your permission. We do not read your messages, we do not post anything for you, and we do not
              collect your password.
            </li>
            <li>If you connect LINE: your LINE user ID, so we can send you campaign notifications.</li>
          </ul>
        </Section>

        <Section title="How we use it">
          <ul className="list-disc space-y-1 pl-5">
            <li>To show you your own performance (Home, Approved content, Revenue, Leaderboard).</li>
            <li>To show the brands and campaign managers of a campaign the results of the content you submitted to it.</li>
            <li>To match creators with campaigns and to calculate creator ranks.</li>
            <li>To send you invites and updates on LINE or as browser notifications.</li>
          </ul>
          <p className="mt-2">We do not sell your data and we do not use it for advertising.</p>
        </Section>

        <Section title="How we store it">
          Data is stored in our database hosted by Supabase. Instagram and TikTok access tokens are encrypted and can only
          be read by our servers. Numbers are refreshed once a day while your account is connected.
        </Section>

        <Section id="removing-your-data" title="Removing your data">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Disconnect Instagram or TikTok at any time from <strong>My profile → Connected accounts</strong>. This deletes
              the stored access token immediately and stops all further updates. You can also remove RollerKluster from your
              Instagram or TikTok app settings, which does the same. If you ask Instagram to delete the data it shared with
              us, we also remove the Instagram numbers from your submissions.
            </li>
            <li>
              To delete your whole account and everything we hold about you, email{' '}
              <a className="font-semibold text-primary" href={`mailto:${CONTACT_EMAIL}?subject=Delete my RollerKluster data`}>{CONTACT_EMAIL}</a>{' '}
              from the email address on your account. We delete it within 30 days and confirm by email.
            </li>
          </ul>
        </Section>

        <Section title="Contact">
          Questions about this policy: <a className="font-semibold text-primary" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </Section>

        <hr className="my-10 border-border" />

        <h2 className="text-2xl font-semibold tracking-tight">นโยบายความเป็นส่วนตัว</h2>
        <p className="mt-1 text-muted-foreground">ปรับปรุงล่าสุด: 9 ธันวาคม 2026</p>

        <Section title="เราคือใคร">
          RollerKluster เป็นแพลตฟอร์มที่เชื่อมครีเอเตอร์นักศึกษากับแคมเปญของแบรนด์และผู้จัดการแคมเปญ นโยบายนี้อธิบายว่าเราเก็บข้อมูลอะไร
          เพื่ออะไร และคุณลบข้อมูลได้อย่างไร
        </Section>

        <Section title="ข้อมูลที่เราเก็บ">
          <ul className="list-disc space-y-1 pl-5">
            <li>ข้อมูลบัญชีที่คุณให้: ชื่อ อีเมล มหาวิทยาลัย คณะ บัญชีโซเชียล หมวดหมู่เนื้อหา และรูปโปรไฟล์</li>
            <li>เนื้อหาที่คุณส่งให้แคมเปญ: ลิงก์โพสต์และหมายเหตุ</li>
            <li>
              หากคุณเชื่อมต่อ Instagram หรือ TikTok: รหัสและชื่อบัญชี จำนวนผู้ติดตาม และสำหรับโพสต์ที่ส่งให้แคมเปญ ได้แก่ ยอดวิว การเข้าถึง
              ไลก์ คอมเมนต์ การแชร์ และการบันทึก เราใช้ API อย่างเป็นทางการของ Instagram และ TikTok เมื่อได้รับอนุญาตจากคุณเท่านั้น
              เราไม่อ่านข้อความ ไม่โพสต์แทนคุณ และไม่เก็บรหัสผ่านของคุณ
            </li>
            <li>หากคุณเชื่อมต่อ LINE: รหัสผู้ใช้ LINE เพื่อส่งการแจ้งเตือนแคมเปญ</li>
          </ul>
        </Section>

        <Section title="เราใช้ข้อมูลอย่างไร">
          <ul className="list-disc space-y-1 pl-5">
            <li>แสดงผลงานของคุณเอง (หน้าแรก เนื้อหาที่อนุมัติ รายได้ อันดับ)</li>
            <li>แสดงผลลัพธ์ของเนื้อหาที่คุณส่งให้แบรนด์และผู้จัดการแคมเปญของแคมเปญนั้น</li>
            <li>จับคู่ครีเอเตอร์กับแคมเปญและคำนวณอันดับครีเอเตอร์</li>
            <li>ส่งคำเชิญและอัปเดตทาง LINE หรือการแจ้งเตือนบนเบราว์เซอร์</li>
          </ul>
          <p className="mt-2">เราไม่ขายข้อมูลของคุณและไม่ใช้เพื่อการโฆษณา</p>
        </Section>

        <Section title="การจัดเก็บ">
          ข้อมูลถูกเก็บในฐานข้อมูลที่โฮสต์โดย Supabase โทเค็นการเข้าถึง Instagram และ TikTok ถูกเข้ารหัสและอ่านได้เฉพาะเซิร์ฟเวอร์ของเรา
          ตัวเลขจะอัปเดตวันละครั้งขณะที่บัญชีเชื่อมต่ออยู่
        </Section>

        <Section title="การลบข้อมูล">
          <ul className="list-disc space-y-1 pl-5">
            <li>ยกเลิกการเชื่อมต่อ Instagram หรือ TikTok ได้ทุกเมื่อที่ <strong>โปรไฟล์ของฉัน → บัญชีที่เชื่อมต่อ</strong> ระบบจะลบโทเค็นทันทีและหยุดอัปเดต</li>
            <li>
              หากต้องการลบบัญชีและข้อมูลทั้งหมด ส่งอีเมลถึง{' '}
              <a className="font-semibold text-primary" href={`mailto:${CONTACT_EMAIL}?subject=Delete my RollerKluster data`}>{CONTACT_EMAIL}</a>{' '}
              จากอีเมลที่ใช้สมัคร เราจะลบภายใน 30 วันและยืนยันทางอีเมล
            </li>
          </ul>
        </Section>
      </div>
    </main>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 text-muted-foreground">{children}</div>
    </section>
  );
}
