'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { postApi } from '@/lib/api-client';
import { useL } from '@/lib/language-context';
import { useUiStore } from '@/lib/ui-store';
import { useInvalidatePortal, useMediaKit } from '@/lib/portal/queries';
import { SocialConnectionsCard } from '@/components/social-connections-card';
import { ConnectLineSection } from '@/components/connect-line-section';
import { CreatorShell } from '../shell';
import { AiScanButton } from '../ai-scan';
import { MediaKitBody, MediaKitSummary } from '../media-kit-view';
import { CopyIcon } from '../icons';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Notice, SectionHead, Switch, cx, useToast } from '../ui';

type Mode = 'creator' | 'brand';

export function CreatorProfilePage() {
  const L = useL();
  const toast = useToast();
  const invalidate = useInvalidatePortal();
  const { sessionUser, creatorAvatarUrl, saveCreatorAvatar } = useUiStore();
  const { data, isLoading, error } = useMediaKit();
  const [mode, setMode] = useState<Mode>('creator');
  const [slug, setSlug] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (data?.settings.slug) setSlug(data.settings.slug);
  }, [data?.settings.slug]);

  const kit = data?.kit ?? null;
  const settings = data?.settings;
  const publicUrl = typeof window !== 'undefined' && settings ? `${window.location.origin}/m/${settings.slug}` : '';

  const saveLink = async (makePublic: boolean, nextSlug = slug) => {
    setLinkError('');
    setSavingLink(true);
    try {
      await postApi('/api/portal/media-kit', { public: makePublic, slug: nextSlug.trim().toLowerCase() });
      await invalidate('media-kit');
      toast(makePublic ? L('เปิดลิงก์ Media Kit แล้ว', 'Media kit link is on') : L('ปิดลิงก์ Media Kit แล้ว', 'Media kit link is off'));
    } catch (saveError) {
      setLinkError(saveError instanceof Error ? saveError.message : L('บันทึกไม่สำเร็จ', 'Could not save.'));
    } finally {
      setSavingLink(false);
    }
  };

  const copyLink = async () => {
    if (!settings?.public) {
      setMode('creator');
      toast(L('เปิดลิงก์สาธารณะก่อน แล้วจึงคัดลอก', 'Turn on the public link first'));
      document.getElementById('media-kit-link')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast(L('คัดลอกลิงก์ Media Kit แล้ว', 'Media kit link copied'));
    } catch {
      toast(publicUrl);
    }
  };

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    setAvatarBusy(true);
    try {
      await saveCreatorAvatar(file);
      toast(L('อัปเดตรูปโปรไฟล์แล้ว', 'Profile photo updated'));
    } catch (uploadError) {
      toast(uploadError instanceof Error ? uploadError.message : L('อัปโหลดไม่สำเร็จ', 'Upload failed'));
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <CreatorShell page="profile">
      <div className="tab-bar">
        <div className="filter-pills">
          <button type="button" className={cx('f-pill', mode === 'creator' && 'active')} onClick={() => setMode('creator')}>{L('โหมดครีเอเตอร์', 'Creator Mode')}</button>
          <button type="button" className={cx('f-pill', mode === 'brand' && 'active')} onClick={() => setMode('brand')}>{L('มุมมองแบรนด์', 'Brand Preview')}</button>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyLink()}><CopyIcon /> {L('คัดลอกลิงก์ Media Kit', 'Copy Media Kit Link')}</button>
      </div>

      {error && <Notice tone="error">{error instanceof Error ? error.message : L('โหลดโปรไฟล์ไม่สำเร็จ', 'Could not load your profile.')}</Notice>}
      {isLoading && <div className="card" style={{ textAlign: 'center', color: 'var(--cp-muted)' }}>{L('กำลังโหลด…', 'Loading…')}</div>}

      {kit && (
        <div className="prof-grid">
          <div className="prof-left">
            <MediaKitSummary
              kit={kit}
              avatarUrl={creatorAvatarUrl}
              avatarWrap={mode === 'creator' ? avatar => (
                <>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/jpg,image/webp" style={{ display: 'none' }} onChange={event => void uploadAvatar(event.target.files?.[0])} />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild disabled={avatarBusy}>
                      <button
                        type="button"
                        aria-label={L('รูปโปรไฟล์', 'Profile photo')}
                        style={{ padding: 0, border: 0, background: 'none', borderRadius: '50%', cursor: 'pointer', opacity: avatarBusy ? 0.5 : 1 }}
                      >
                        {avatar}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-44 rounded-xl p-1">
                      {creatorAvatarUrl && (
                        <DropdownMenuItem className="cursor-pointer rounded-lg px-3 py-2" onSelect={() => setViewingPhoto(true)}>
                          {L('ดูรูปโปรไฟล์', 'View photo')}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem className="cursor-pointer rounded-lg px-3 py-2" onSelect={() => fileRef.current?.click()}>
                        {L('อัปโหลดรูปใหม่', 'Upload new photo')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Dialog open={viewingPhoto} onOpenChange={setViewingPhoto}>
                    <DialogContent aria-describedby={undefined} className="w-auto max-w-[min(90vw,420px)] rounded-2xl p-6 sm:max-w-[420px]">
                      <DialogTitle className="sr-only">{kit.name}</DialogTitle>
                      {creatorAvatarUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={creatorAvatarUrl} alt={kit.name} style={{ width: 'min(80vw, 360px)', aspectRatio: '1', borderRadius: '50%', objectFit: 'cover' }} />
                      )}
                    </DialogContent>
                  </Dialog>
                </>
              ) : undefined}
              actions={mode === 'creator' ? (
                <Link href="/account" className="btn btn-outline" style={{ width: '100%' }}>{L('แก้ไขโปรไฟล์', 'Edit Profile')}</Link>
              ) : null}
            />
          </div>

          <MediaKitBody
            kit={kit}
            insightAction={mode === 'creator' ? <AiScanButton small /> : null}
            extra={mode === 'creator' ? (
              <>
                <SocialConnectionsCard />
                {sessionUser && <ConnectLineSection userId={sessionUser.id} />}

                <div className="card" id="media-kit-link">
                  <SectionHead
                    title={L('ลิงก์ Media Kit สาธารณะ', 'Public Media Kit Link')}
                    sub={L('แชร์ให้แบรนด์ดูโปรไฟล์ ผลงาน และข้อมูลผู้ชมของคุณ (ไม่แสดงอีเมล เบอร์โทร หรือข้อมูลการเงิน)', 'Share with brands: profile, work and audience (never your email, phone or payout details)')}
                  >
                    <Switch
                      on={Boolean(settings?.public)}
                      disabled={savingLink}
                      label={L('เปิดลิงก์สาธารณะ', 'Public link')}
                      onChange={next => void saveLink(next)}
                    />
                  </SectionHead>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, color: 'var(--cp-muted)' }}>{typeof window !== 'undefined' ? window.location.host : ''}/m/</span>
                    <input className="input" style={{ maxWidth: 240 }} value={slug} onChange={event => setSlug(event.target.value)} aria-label={L('ชื่อลิงก์', 'Link name')} />
                    <button type="button" className="btn btn-outline btn-sm" disabled={savingLink || slug === settings?.slug} onClick={() => void saveLink(Boolean(settings?.public))}>
                      {L('บันทึกชื่อลิงก์', 'Save link name')}
                    </button>
                    {settings?.public && (
                      <a href={`/m/${settings.slug}`} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm">{L('เปิดดู', 'Open')}</a>
                    )}
                  </div>
                  {linkError && <div style={{ marginTop: 10 }}><Notice tone="error">{linkError}</Notice></div>}
                </div>
              </>
            ) : null}
          />
        </div>
      )}
    </CreatorShell>
  );
}
